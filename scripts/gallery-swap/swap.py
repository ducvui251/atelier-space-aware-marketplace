"""Swap which exhibitions the public sees, through the site's own API. Previews unless told to write."""
import argparse
import getpass
import json
import math
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from slots import load_slots, slot_transform, wall_id

BASE_URL = "https://atelierartspaces.page"
USER_AGENT = "gallery-swap/1.0"  # the site refuses Python's default agent

# Floor size and visitor start per room, copied from the web app's room options. Without a scene the
# visitor starts at a generic point (in the garden room, outside the gallery walls).
ROOM_SCENES = {
    "vr-gallery-japanese-garden": (30.7208, 32.2773, [0, 12.9], 0),
    "vr-gallery-product-painting": (11.4184, 5.2144, [-4.6, 0], -math.pi / 2),
    "vr-gallery-house-baked": (13.76, 16.88, [0.8, 4.5], 0),
}


def scene_for(room: str) -> dict:
    width, depth, spawn, yaw = ROOM_SCENES[room]
    return {"version": 1, "activeLevelId": "ground-level", "walls": [],
            "levels": [{"id": "ground-level", "name": "Ground level", "elevation": 0,
                        "floor": {"width": width, "depth": depth}}],
            "viewerSpawn": {"levelId": "ground-level", "position": spawn, "cameraYaw": yaw}}


class SwapError(Exception):
    pass


class HttpApi:
    def __init__(self, base: str, opener=urllib.request.urlopen, sleep=time.sleep):
        self.base, self.opener, self.sleep, self.token = base, opener, sleep, None

    def _call(self, method: str, path: str, body: dict | None = None):
        headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        data = None
        if body is not None:
            data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
        for wait in (2, 4, 8, None):
            request = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
            try:
                with self.opener(request, timeout=90) as response:
                    return json.loads(response.read() or b"null")
            except urllib.error.HTTPError as error:
                if error.code in (429, 503) and wait:
                    self.sleep(wait)
                    continue
                # Only the server's own message: never the request body or headers, which can hold credentials.
                try:
                    reason = json.loads(error.read())["error"]
                except Exception:
                    reason = error.reason
                raise SwapError(f"{method} {path} failed with {error.code}: {reason}") from None
            except (urllib.error.URLError, TimeoutError) as error:
                raise SwapError(f"{method} {path} could not reach the site: {getattr(error, 'reason', error)}") from None

    def login(self, email: str, password: str) -> None:
        result = self._call("POST", "/api/auth/login", {"email": email, "password": password})
        if result["user"].get("role") != "admin":
            raise SwapError("That account is not an admin.")
        self.token = result["token"]

    def catalog(self) -> list[dict]:
        return self._call("GET", "/api/artworks")["items"]

    def list_exhibitions(self) -> list[dict]:
        return self._call("GET", "/api/exhibitions")["items"]

    def create(self, body: dict) -> dict:
        return self._call("POST", "/api/exhibitions", body)

    def placements(self, id: str) -> list[dict]:
        return self._call("GET", f"/api/exhibitions/{id}/placements")["items"]

    def place(self, id: str, body: dict) -> dict:
        return self._call("POST", f"/api/exhibitions/{id}/placements", body)

    def set_status(self, id: str, status: str) -> None:
        self._call("PATCH", f"/api/exhibitions/{id}", {"status": status})


def eligible(artwork: dict) -> bool:
    return (artwork.get("verificationStatus") == "verified" and artwork.get("creationMethod") == "human"
            and artwork.get("aiDetectionStatus") == "none")


def preflight(api, manifest: dict) -> None:
    """Raise listing every reason not to start. Reads only."""
    problems = []
    existing = {e["slug"]: e for e in api.list_exhibitions()}
    works = {a["id"]: a for a in api.catalog()}
    new_slugs = {e["slug"] for e in manifest["exhibitions"]}
    picked = set()

    for slug in manifest["retire"]:
        if slug not in existing:
            problems.append(f"exhibition to retire not found: {slug}")
            continue
        old = existing[slug]
        if old.get("type", "individual") != "individual":
            problems.append(f"{slug}: a group exhibition cannot be moved back to draft")
            continue
        walls = [p.get("wallId") for p in api.placements(old["id"])]
        if walls:
            room = old["roomTemplateId"]
            valid = {wall_id(room, i) for i in range(len(load_slots(room)))}
            if len(walls) != len(set(walls)) or not set(walls) <= valid:
                problems.append(f"{slug}: has paintings outside its slots, so the site would refuse to unpublish it")

    for plan in manifest["exhibitions"]:
        room, slug, ids = plan["room"], plan["slug"], plan["artworkIds"]
        slots = len(load_slots(room))
        if len(ids) != slots:
            problems.append(f"{slug}: {len(ids)} paintings for {slots} slots")
        for artwork_id in ids:
            if artwork_id in picked:
                problems.append(f"{slug}: painting {artwork_id} is used twice")
            picked.add(artwork_id)
            if artwork_id not in works:
                problems.append(f"{slug}: painting {artwork_id} is not in the catalog")
            elif not eligible(works[artwork_id]):
                problems.append(f"{slug}: painting {artwork_id} is not a verified human-made work")

        current = existing.get(slug)
        if not current:
            continue
        if current["roomTemplateId"] != room or current.get("type", "individual") != "individual":
            problems.append(f"{slug}: that address already belongs to another exhibition")
            continue
        wanted = {wall_id(room, i): artwork_id for i, artwork_id in enumerate(ids)}
        for placement in api.placements(current["id"]):
            if wanted.get(placement.get("wallId")) != placement["artworkId"]:
                problems.append(f"{slug}: {placement.get('wallId')} already holds a different painting")

    for exhibition in existing.values():
        if exhibition["status"] != "published" or exhibition["slug"] in new_slugs or exhibition["slug"] in manifest["retire"]:
            continue
        for placement in api.placements(exhibition["id"]):
            if placement["artworkId"] in picked:
                problems.append(f"painting {placement['artworkId']} already hangs in {exhibition['slug']}")

    if problems:
        raise SwapError("Nothing was changed.\n  " + "\n  ".join(problems))


def _missing(api, plan: dict, exhibition: dict | None) -> list[tuple[int, str]]:
    filled = {p.get("wallId") for p in api.placements(exhibition["id"])} if exhibition else set()
    return [(i, a) for i, a in enumerate(plan["artworkIds"]) if wall_id(plan["room"], i) not in filled]


def apply(api, manifest: dict, write: bool, log=print) -> None:
    preflight(api, manifest)
    say = log if write else lambda line: log("would: " + line)
    existing = {e["slug"]: e for e in api.list_exhibitions()}

    for plan in manifest["exhibitions"]:
        if plan["slug"] in existing:
            continue
        say(f"create draft {plan['slug']} in {plan['room']}")
        if write:
            existing[plan["slug"]] = api.create({"title": plan["title"], "slug": plan["slug"],
                                                 "description": plan["description"], "roomTemplateId": plan["room"],
                                                 "scene": scene_for(plan["room"])})

    for plan in manifest["exhibitions"]:
        exhibition = existing.get(plan["slug"])
        missing = _missing(api, plan, exhibition)
        say(f"hang {len(missing)} paintings in {plan['slug']}")
        if not write:
            continue
        slots = load_slots(plan["room"])
        for i, artwork_id in missing:
            api.place(exhibition["id"], {"artworkId": artwork_id, "wallId": wall_id(plan["room"], i),
                                         "order": i, **slot_transform(slots[i])})

    if write:
        # Every room must be full before any of them goes public.
        for plan in manifest["exhibitions"]:
            missing = _missing(api, plan, existing[plan["slug"]])
            if missing:
                raise SwapError(f"{plan['slug']}: {len(missing)} slots are still empty; nothing was published")

    changes = [(p["slug"], "published") for p in manifest["exhibitions"]] + [(s, "draft") for s in manifest["retire"]]
    for slug, status in changes:
        exhibition = existing.get(slug)
        if exhibition and exhibition["status"] == status:
            continue
        say(f"{'publish' if status == 'published' else 'unpublish'} {slug}")
        if write:
            api.set_status(exhibition["id"], status)


def rollback(api, manifest: dict, log=print) -> None:
    existing = {e["slug"]: e for e in api.list_exhibitions()}
    changes = [(s, "published") for s in manifest["retire"]] + [(p["slug"], "draft") for p in manifest["exhibitions"]]
    for slug, status in changes:
        exhibition = existing.get(slug)
        if not exhibition or exhibition["status"] == status:
            continue
        log(f"{'republish' if status == 'published' else 'unpublish'} {slug}")
        api.set_status(exhibition["id"], status)


def main() -> int:
    parser = argparse.ArgumentParser(description="Preview (default), apply or roll back the gallery swap.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="make the changes")
    mode.add_argument("--rollback", action="store_true", help="republish the retired two, unpublish the new three")
    args = parser.parse_args()
    manifest = json.loads(Path(__file__).with_name("manifest.json").read_text(encoding="utf-8"))
    api = HttpApi(BASE_URL)
    try:
        print(f"Site: {BASE_URL}")
        api.login(input("Admin email: ").strip(), getpass.getpass("Admin password: "))
        if args.rollback:
            rollback(api, manifest)
        else:
            apply(api, manifest, write=False)
            if args.apply:
                if input("Type yes to make these changes: ").strip() != "yes":
                    print("Nothing was changed.")
                    return 0
                apply(api, manifest, write=True)
        print("Done." if args.apply or args.rollback else "Preview only. Nothing was changed.")
        return 0
    except SwapError as error:
        print(f"Stopped: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
