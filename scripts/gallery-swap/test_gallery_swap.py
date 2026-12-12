import io
import json
import struct
import unittest
import urllib.error

from curate import assign, crop_loss, image_size
from slots import ROOMS, load_slots, slot_transform, wall_id
from swap import HttpApi, SwapError, apply, eligible, rollback

OLD = ["hallwyl-museum-first-floor", "the-picture-gallery"]
NEW = ["garden-pavilion", "open-country", "faces-at-home"]


def work(i, **changes):
    return {"id": f"a{i}", "verificationStatus": "verified", "creationMethod": "human", "aiDetectionStatus": "none", **changes}


def manifest():
    ids = iter(f"a{i}" for i in range(62))
    return {"retire": list(OLD), "exhibitions": [
        {"room": room, "slug": slug, "title": slug, "description": slug, "artworkIds": [next(ids) for _ in range(count)]}
        for room, slug, count in zip(ROOMS, NEW, (36, 12, 14))]}


class FakeApi:
    def __init__(self):
        self.works = [work(i) for i in range(80)]
        self.exhibitions = [self.row(slug, slug, slug, "published") for slug in OLD]
        self.hung = {slug: [] for slug in OLD}
        self.writes = []
        self.created = []
        self.fail = None  # (kind, nth call of that kind that raises)

    @staticmethod
    def row(id, slug, room, status, type="individual"):
        return {"id": id, "slug": slug, "roomTemplateId": room, "status": status, "type": type}

    def write(self, kind, *detail):
        if self.fail == (kind, self.count(kind) + 1):
            self.fail = None
            self.writes.append(("failed-" + kind,))
            raise SwapError("boom")
        self.writes.append((kind, *detail))

    def count(self, kind):
        return sum(w[0] == kind for w in self.writes)

    def catalog(self):
        return self.works

    def list_exhibitions(self):
        return [dict(e) for e in self.exhibitions]

    def create(self, body):
        self.write("create", body["slug"])
        self.created.append(body)
        row = self.row(body["slug"], body["slug"], body["roomTemplateId"], "draft")
        self.exhibitions.append(row)
        self.hung[row["id"]] = []
        return dict(row)

    def placements(self, id):
        return list(self.hung[id])

    def place(self, id, body):
        self.write("place", id, body["wallId"])
        self.hung[id].append(body)
        return body

    def set_status(self, id, status):
        self.write("status", id, status)
        next(e for e in self.exhibitions if e["id"] == id)["status"] = status

    def status(self, slug):
        return next(e["status"] for e in self.exhibitions if e["slug"] == slug)

    def status_changes(self):
        return [w[1:] for w in self.writes if w[0] == "status"]


def quiet(*_):
    pass


class SwapTests(unittest.TestCase):
    def setUp(self):
        self.api, self.manifest = FakeApi(), manifest()

    def run_apply(self, write=True):
        apply(self.api, self.manifest, write=write, log=quiet)

    def assert_refused(self, word):
        with self.assertRaises(SwapError) as ctx:
            self.run_apply()
        self.assertIn(word, str(ctx.exception))
        self.assertEqual(self.api.writes, [])

    def test_preview_writes_nothing(self):
        lines = []
        apply(self.api, self.manifest, write=False, log=lines.append)
        self.assertEqual(self.api.writes, [])
        self.assertTrue(any("garden-pavilion" in line for line in lines))

    def test_apply_fills_publishes_then_retires(self):
        self.run_apply()
        self.assertEqual([len(self.api.hung[s]) for s in NEW], [36, 12, 14])
        self.assertEqual(self.api.status_changes(), [(n, "published") for n in NEW] + [(o, "draft") for o in OLD])
        body = self.api.hung["faces-at-home"][1]
        self.assertEqual((body["artworkId"], body["wallId"], body["order"]), ("a49", "premade-vr-gallery-house-baked-1", 1))

    def test_rerun_adds_nothing(self):
        self.run_apply()
        before = len(self.api.writes)
        self.run_apply()
        self.assertEqual(len(self.api.writes), before)

    def test_resume_after_failed_placement(self):
        self.api.fail = ("place", 20)
        with self.assertRaises(SwapError):
            self.run_apply()
        self.assertEqual(self.api.status_changes(), [])
        self.run_apply()
        self.assertEqual((self.api.count("create"), self.api.count("place")), (3, 62))

    def test_third_publish_fails_keeps_old_published(self):
        self.api.fail = ("status", 3)
        with self.assertRaises(SwapError):
            self.run_apply()
        self.assertEqual([self.api.status(o) for o in OLD], ["published", "published"])

    def test_unfilled_slot_blocks_publishing(self):
        self.api.place = lambda id, body: body  # accepted but never stored
        with self.assertRaises(SwapError):
            self.run_apply()
        self.assertEqual(self.api.status_changes(), [])

    def test_foreign_painting_in_slot(self):
        self.api.exhibitions.append(FakeApi.row("x", "open-country", ROOMS[1], "draft"))
        self.api.hung["x"] = [{"artworkId": "a79", "wallId": wall_id(ROOMS[1], 0)}]
        self.assert_refused("different painting")

    def test_slug_used_by_other_room(self):
        self.api.exhibitions.append(FakeApi.row("x", "open-country", "white-cube", "draft"))
        self.assert_refused("open-country")

    def test_ineligible_artwork(self):
        self.api.works[3] = work(3, verificationStatus="rejected")
        self.assert_refused("a3")

    def test_missing_artwork(self):
        del self.api.works[5]
        self.assert_refused("a5")

    def test_artwork_published_elsewhere(self):
        self.api.exhibitions.append(FakeApi.row("r", "round-gallery", "vr-gallery-round-baked", "published"))
        self.api.hung["r"] = [{"artworkId": "a7", "wallId": "w"}]
        self.assert_refused("round-gallery")

    def test_repeated_artwork(self):
        self.manifest["exhibitions"][1]["artworkIds"][0] = "a0"
        self.assert_refused("a0")

    def test_wrong_count(self):
        self.manifest["exhibitions"][2]["artworkIds"].pop()
        self.assert_refused("faces-at-home")

    def test_retire_slug_missing(self):
        self.manifest["retire"] = ["no-such-exhibition"]
        self.assert_refused("no-such-exhibition")

    def test_new_rooms_get_their_start_position(self):
        self.run_apply()
        spawns = [(b["scene"]["viewerSpawn"]["position"], round(b["scene"]["viewerSpawn"]["cameraYaw"], 3))
                  for b in self.api.created]
        self.assertEqual(spawns, [([0, 12.9], 0), ([-4.6, 0], -1.571), ([0.8, 4.5], 0)])
        scene = self.api.created[1]["scene"]
        self.assertEqual(scene["levels"][0]["floor"], {"width": 11.4184, "depth": 5.2144})
        self.assertEqual(scene["viewerSpawn"]["levelId"], scene["activeLevelId"])

    def test_retire_group_exhibition_refused(self):
        self.api.exhibitions[0]["type"] = "public"
        self.assert_refused(OLD[0])

    def test_retire_exhibition_the_server_would_not_unpublish(self):
        # The server re-checks every hung painting on unpublish; a stale slot would fail after the new rooms went live.
        self.api.hung[OLD[0]] = [{"artworkId": "a70", "wallId": f"premade-{OLD[0]}-999"}]
        self.assert_refused(OLD[0])

    def test_ai_work_is_not_eligible(self):
        self.assertTrue(eligible(work(1)))
        self.assertFalse(eligible(work(1, creationMethod="ai")))
        self.assertFalse(eligible(work(1, aiDetectionStatus="flagged")))

    def test_rollback_restores_statuses(self):
        self.run_apply()
        rollback(self.api, self.manifest, log=quiet)
        self.assertEqual([self.api.status(s) for s in OLD + NEW], ["published"] * 2 + ["draft"] * 3)


class FakeOpener:
    def __init__(self, *replies):
        self.replies, self.requests = list(replies), []

    def __call__(self, request, timeout=None):
        self.requests.append(request)
        status, body = self.replies.pop(0)
        raw = io.BytesIO(json.dumps(body).encode())
        if status >= 300:
            raise urllib.error.HTTPError(request.full_url, status, "x", {}, raw)
        return raw


ADMIN = (200, {"token": "t0k", "user": {"role": "admin"}})


class HttpTests(unittest.TestCase):
    def api(self, *replies):
        self.opener, self.waits = FakeOpener(*replies), []
        return HttpApi("https://example.test", opener=self.opener, sleep=self.waits.append)

    def test_sends_agent_and_token(self):
        api = self.api(ADMIN, (200, {"items": []}))
        api.login("a@example.test", "pw")
        self.assertEqual(api.list_exhibitions(), [])
        request = self.opener.requests[-1]
        self.assertEqual(request.get_header("User-agent"), "gallery-swap/1.0")
        self.assertEqual(request.get_header("Authorization"), "Bearer t0k")

    def test_non_admin_rejected(self):
        api = self.api((200, {"token": "t", "user": {"role": "artist"}}))
        with self.assertRaises(SwapError):
            api.login("a@example.test", "pw")

    def test_bad_password_message_hides_password(self):
        api = self.api((401, {"error": "Invalid email or password"}))
        with self.assertRaises(SwapError) as ctx:
            api.login("a@example.test", "s3cret-value")
        self.assertIn("401", str(ctx.exception))
        self.assertNotIn("s3cret-value", str(ctx.exception))

    def test_set_status_patches(self):
        api = self.api((200, {}))
        api.set_status("abc", "draft")
        request = self.opener.requests[-1]
        self.assertEqual((request.get_method(), request.full_url), ("PATCH", "https://example.test/api/exhibitions/abc"))
        self.assertEqual(json.loads(request.data), {"status": "draft"})

    def test_retries_busy_server(self):
        api = self.api((429, {}), (503, {}), (200, {"items": [1]}))
        self.assertEqual(api.catalog(), [1])
        self.assertEqual(self.waits, [2, 4])

    def test_gives_up_after_three_retries(self):
        api = self.api(*[(503, {})] * 4)
        with self.assertRaises(SwapError):
            api.catalog()
        self.assertEqual(self.waits, [2, 4, 8])


def pic(id, w, h):
    return {"id": id, "widthPx": w, "heightPx": h}


class CurateTests(unittest.TestCase):
    def test_png_size(self):
        data = b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", 640, 480)
        self.assertEqual(image_size(data), (640, 480))

    def test_jpeg_size(self):
        app0 = b"\xff\xe0" + struct.pack(">H", 4) + b"ab"
        sof0 = b"\xff\xc0" + struct.pack(">HBHH", 11, 8, 480, 640)
        self.assertEqual(image_size(b"\xff\xd8" + app0 + sof0), (640, 480))

    def test_crop_loss(self):
        self.assertAlmostEqual(crop_loss(200, 100, {"width": 1, "height": 1}), 0.5)

    def test_assign_uses_each_work_once(self):
        slots = [{"width": 1, "height": 1}] * 3
        ids = assign([pic("a", 100, 100), pic("b", 100, 100), pic("c", 100, 105)], slots)
        self.assertEqual(sorted(ids), ["a", "b", "c"])

    def test_assign_finds_a_full_hang_greedy_choice_would_miss(self):
        slots = [{"width": 1.1, "height": 1}, {"width": 1.25, "height": 1}]
        # "a" fits both, "b" only the first slot.
        self.assertEqual(assign([pic("a", 115, 100), pic("b", 100, 100)], slots), ["b", "a"])

    def test_assign_refuses_to_pad(self):
        with self.assertRaises(ValueError) as ctx:
            assign([pic("a", 100, 100), pic("b", 300, 100)], [{"width": 1, "height": 1}] * 2)
        self.assertIn("1", str(ctx.exception))


class SlotTests(unittest.TestCase):
    def test_slot_counts(self):
        self.assertEqual([len(load_slots(r)) for r in ROOMS], [36, 12, 14])

    def test_wall_id(self):
        self.assertEqual(wall_id("vr-gallery-house-baked", 3), "premade-vr-gallery-house-baked-3")

    def test_transform_from_normal(self):
        t = slot_transform({"center": [4.02484, 1.85246, 0.99517], "normal": [-1, 0]})
        self.assertAlmostEqual(t["positionX"], 4.00984)
        self.assertAlmostEqual(t["positionY"], 1.85246)
        self.assertAlmostEqual(t["positionZ"], 0.99517)
        self.assertAlmostEqual(t["rotationY"], -90)
        self.assertEqual((t["rotationX"], t["rotationZ"], t["scale"]), (0, 0, 1))

    def test_explicit_rotation_wins(self):
        t = slot_transform(load_slots(ROOMS[0])[0])
        self.assertEqual((t["rotationX"], t["rotationZ"]), (-180, -180))


if __name__ == "__main__":
    unittest.main()
