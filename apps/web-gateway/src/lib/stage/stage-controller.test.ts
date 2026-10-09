import { describe, expect, it } from "vitest";
import { createStageController, type StageView } from "./stage-controller";

type Controller = ReturnType<typeof createStageController>;

/**
 * The hops seen while ticking from `from` to `to` every 10 ms, in order, as "a→b" in the direction played:
 * t rising means outer→inner, t falling means inner→outer, so 0→1, 1→0, 0→1 stays three entries.
 */
function hopsSeen(c: Controller, from: number, to: number) {
  const seen: string[] = [];
  let prev: StageView["hop"] = null;
  for (let now = from; now <= to; now += 10) {
    const { hop } = c.tick(now);
    if (hop && prev && hop.outer === prev.outer && hop.inner === prev.inner && hop.t !== prev.t) {
      const key = hop.t > prev.t ? `${hop.outer}→${hop.inner}` : `${hop.inner}→${hop.outer}`;
      if (seen.at(-1) !== key) seen.push(key);
    }
    prev = hop;
  }
  return seen;
}

describe("createStageController", () => {
  it("shows the first route without travel, and ignores the room it already stands in", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    expect(c.tick(0)).toEqual({ room: 0, hop: null, crossfade: null, copy: "visible", copyRoom: 0, door: null, veil: false });
    c.setRoute(0, 50);
    expect(c.tick(50)).toMatchObject({ room: 0, hop: null, copy: "visible" });
  });

  it("hides the copy, waits exitMs, then plays one 1700 ms hop to a neighbour", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(1, 100);
    expect(c.tick(100)).toMatchObject({ room: 0, hop: null, copy: "hidden", copyRoom: 0 });
    expect(c.tick(100 + 140).hop).toEqual({ outer: 0, inner: 1, t: 0 });
    expect(c.tick(100 + 140 + 850).hop?.t).toBeCloseTo(0.5, 9);
    expect(c.tick(100 + 140 + 1699)).toMatchObject({ copy: "hidden", copyRoom: 0 });
    expect(c.tick(100 + 140 + 1700)).toEqual({ room: 1, hop: null, crossfade: null, copy: "visible", copyRoom: 1, door: null, veil: false });
  });

  it("jumping 0 -> 3 rushes through rooms 1 and 2: three 100 ms hops back to back, copy hidden until the last ends", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(3, 1000); // exit 1000..1140, hops 1140..1240, 1240..1340, 1340..1440
    expect(hopsSeen(c, 1000, 1700)).toEqual(["0→1", "1→2", "2→3"]);
    expect(c.tick(1190)).toMatchObject({ room: 0, hop: { outer: 0, inner: 1, t: 0.5, rush: { i: 0, n: 3, p: 0.5 } } });
    expect(c.tick(1290)).toMatchObject({ room: 1, hop: { outer: 1, inner: 2, t: 0.5, rush: { i: 1, n: 3, p: 0.5 } } });
    expect(c.tick(1390)).toMatchObject({ room: 2, hop: { outer: 2, inner: 3, t: 0.5, rush: { i: 2, n: 3, p: 0.5 } } });
    expect(c.tick(1439)).toMatchObject({ copy: "hidden", copyRoom: 0 });
    expect(c.tick(1440)).toMatchObject({ room: 3, hop: null, crossfade: null, copy: "visible", copyRoom: 3 });
  });

  it("rushes backwards 3 -> 0 (outer 2, 1, 0, t falling from 1), while one room at a time stays a calm walk", () => {
    const c = createStageController();
    c.setRoute(3, 0);
    c.setRoute(0, 1000);
    expect(hopsSeen(c, 1000, 1700)).toEqual(["3→2", "2→1", "1→0"]);
    expect(c.tick(1140).hop).toEqual({ outer: 2, inner: 3, t: 1, rush: { i: 0, n: 3, p: 0 } });
    expect(c.tick(1190).hop).toEqual({ outer: 2, inner: 3, t: 0.5, rush: { i: 0, n: 3, p: 0.5 } });
    expect(c.tick(1440)).toMatchObject({ room: 0, hop: null, copy: "visible", copyRoom: 0 });
    c.setRoute(1, 3000); // the next door along the axis: the calm 1700 ms walk, no rush flag
    expect(c.tick(3140 + 850).hop).toEqual({ outer: 0, inner: 1, t: 0.5 });
  });

  it("retargets during a hop: finishes 0 -> 1, then goes on to 2 without going back", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(1, 1000); // hop 0->1 runs 1140..2840
    c.setRoute(2, 1990);
    expect(c.tick(2415).hop).toEqual({ outer: 0, inner: 1, t: 0.75 });
    expect(hopsSeen(c, 1990, 4540)).toEqual(["0→1", "1→2"]);
    expect(c.tick(2840 + 850)).toMatchObject({ room: 1, hop: { outer: 1, inner: 2, t: 0.5 }, copy: "hidden", copyRoom: 0 });
    expect(c.tick(4540)).toMatchObject({ room: 2, hop: null, copy: "visible", copyRoom: 2 });
  });

  it("retargets back to the origin: finishes 0 -> 1, then plays 1 -> 0 in reverse", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(1, 1000);
    c.setRoute(0, 1990);
    expect(hopsSeen(c, 1990, 4540)).toEqual(["0→1", "1→0"]);
    expect(c.tick(2839).hop?.t).toBeCloseTo(1, 2);
    expect(c.tick(2840)).toMatchObject({ room: 1, hop: { outer: 0, inner: 1, t: 1 }, copy: "hidden" });
    expect(c.tick(2840 + 850).hop?.t).toBeCloseTo(0.5, 9);
    expect(c.tick(4540)).toMatchObject({ room: 0, hop: null, copy: "visible", copyRoom: 0 });
  });

  it("turns the stage off on null mid-travel, and re-enters without travel while the cancelled trip would still run", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(3, 1000); // would run until 3840
    c.setRoute(null, 1500);
    expect(c.tick(1500)).toMatchObject({ room: null, hop: null, crossfade: null, copyRoom: null });
    expect(c.tick(1800)).toMatchObject({ room: null, hop: null });
    c.setRoute(2, 2000);
    for (const now of [2000, 2500, 3000, 3839, 4000]) {
      expect(c.tick(now)).toMatchObject({ room: 2, hop: null, crossfade: null, copy: "visible", copyRoom: 2 });
    }
  });

  it("survives rapid clicks: 0 -> 3, then 1 and 2 mid-rush, and settles on the last one", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(3, 100); // exit 100..240, rush hop 0->1 240..340 (then 1->2, 2->3)
    c.setRoute(1, 300); // only the hop already playing is kept
    c.setRoute(2, 320); // after it: the single step 1->2 is a calm walk, 1700 ms, 340..2040
    expect(hopsSeen(c, 100, 3000)).toEqual(["0→1", "1→2"]);
    expect(c.tick(339)).toMatchObject({ hop: { outer: 0, inner: 1 }, copy: "hidden", copyRoom: 0 });
    expect(c.tick(340)).toMatchObject({ room: 1, hop: { outer: 1, inner: 2, t: 0 } });
    expect(c.tick(2039)).toMatchObject({ copy: "hidden", copyRoom: 0 });
    for (const now of [2040, 3000, 6000]) {
      expect(c.tick(now)).toEqual({ room: 2, hop: null, crossfade: null, copy: "visible", copyRoom: 2, door: null, veil: false });
    }
  });

  it("retargets back to the origin during the exit wait without ever hopping", () => {
    const c = createStageController();
    c.setRoute(0, 0);
    c.setRoute(1, 100);
    c.setRoute(0, 110);
    expect(c.tick(110)).toMatchObject({ room: 0, hop: null, copy: "hidden" });
    for (let now = 100; now <= 2000; now += 10) expect(c.tick(now).hop).toBeNull();
    expect(c.tick(240)).toMatchObject({ room: 0, hop: null, copy: "visible", copyRoom: 0 });
  });

  it("keeps hop t within 0..1 for a tick before a retargeted segment's start", () => {
    const forward = createStageController();
    forward.setRoute(0, 0);
    forward.setRoute(1, 100); // hop 0->1 starts at 240
    forward.setRoute(2, 1000);
    expect(forward.tick(239).hop).toEqual({ outer: 0, inner: 1, t: 0 });

    const reverse = createStageController();
    reverse.setRoute(1, 0);
    reverse.setRoute(0, 100); // hop 1->0 starts at 240
    reverse.setRoute(1, 1000);
    expect(reverse.tick(239).hop).toEqual({ outer: 0, inner: 1, t: 1 });
  });

  it("cross-fades for fadeMs instead of hopping in fade mode (mode is read at each setRoute)", () => {
    let mode: "full" | "fade" = "fade";
    const c = createStageController({ mode: () => mode });
    c.setRoute(0, 0);
    c.setRoute(3, 1000);
    expect(c.tick(1000)).toMatchObject({ room: 0, crossfade: null, copy: "hidden" });
    expect(c.tick(1140).crossfade).toEqual({ from: 0, to: 3, t: 0 });
    expect(c.tick(1240)).toMatchObject({ room: 0, crossfade: { from: 0, to: 3, t: 0.5 }, copy: "hidden", copyRoom: 0 });
    expect(hopsSeen(c, 1000, 1340)).toEqual([]);
    expect(c.tick(1340)).toMatchObject({ room: 3, crossfade: null, copy: "visible", copyRoom: 3 });
    mode = "full";
    c.setRoute(2, 2000);
    expect(c.tick(2140)).toMatchObject({ crossfade: null, hop: { outer: 2, inner: 3, t: 1 } });
  });

  it("snaps to the target once travel outlasts failsafeMs", () => {
    const c = createStageController({ failsafeMs: 1000, hopMs: 5000 });
    c.setRoute(0, 0);
    c.setRoute(1, 100);
    expect(c.tick(1100).hop).not.toBeNull();
    expect(c.tick(100 + 1001)).toMatchObject({ room: 1, hop: null, copy: "visible", copyRoom: 1 });
  });
});

describe("enter: the exhibition door", () => {
  const OFF: StageView = { room: null, hop: null, crossfade: null, copy: "hidden", copyRoom: null, door: null, veil: false };
  const inRoom3 = (v: Partial<StageView>): StageView => ({ room: 3, hop: null, crossfade: null, copy: "hidden", copyRoom: 3, door: null, veil: false, ...v });

  /** Room 3 settled, door entered at 1000: the copy leaves until 1140, the door plays 1140..3040, the veil is up from 3040. */
  function entered() {
    const c = createStageController();
    c.setRoute(3, 0);
    c.enter(1000);
    return c;
  }

  it("hides the copy at once, waits exitMs, plays door t 0 -> 1 over 1900 ms in room 3, then raises the veil", () => {
    const c = entered();
    expect(c.tick(1000)).toEqual(inRoom3({}));
    expect(c.tick(1139)).toEqual(inRoom3({}));
    expect(c.tick(1140)).toEqual(inRoom3({ door: { t: 0 } }));
    expect(c.tick(1140 + 475)).toEqual(inRoom3({ door: { t: 0.25 } }));
    expect(c.tick(1140 + 950)).toEqual(inRoom3({ door: { t: 0.5 } }));
    expect(c.tick(3039).door?.t).toBeCloseTo(1, 2);
    expect(c.tick(3040)).toEqual(inRoom3({ veil: true }));
    expect(c.tick(6000)).toEqual(inRoom3({ veil: true })); // holds until the landing route commits
  });

  it("the landing route (stage off) keeps the veil 300 ms, then the stage is simply off", () => {
    const c = entered();
    c.setRoute(null, 3200);
    expect(c.tick(3200)).toEqual({ ...OFF, veil: true });
    expect(c.tick(3499)).toEqual({ ...OFF, veil: true });
    expect(c.tick(3500)).toEqual(OFF);
    expect(c.tick(20000)).toEqual(OFF);
  });

  it("a stage route clears the veil at once: back to Exhibitions shows the room, another room travels from 3", () => {
    const back = entered();
    back.setRoute(null, 3200);
    back.setRoute(3, 3300);
    expect(back.tick(3300)).toEqual(inRoom3({ copy: "visible" }));

    const away = entered();
    away.setRoute(2, 3200); // e.g. browser back while the veil is still up
    expect(away.tick(3200)).toEqual(inRoom3({}));
    expect(away.tick(3340).hop).toEqual({ outer: 2, inner: 3, t: 1 });
    expect(away.tick(3340 + 1700)).toMatchObject({ room: 2, hop: null, copy: "visible", door: null, veil: false });
  });

  it("failsafe: the veil drops 8000 ms after the door ends if no route ever commits, and the door works again", () => {
    const c = entered();
    expect(c.tick(3040 + 7999).veil).toBe(true);
    expect(c.tick(3040 + 8000)).toEqual(inRoom3({ copy: "visible" }));
    c.enter(12000);
    expect(c.tick(12140)).toEqual(inRoom3({ door: { t: 0 } }));
  });

  it("the failsafe still caps a late landing route", () => {
    const c = entered();
    c.setRoute(null, 3040 + 7900); // 300 ms later would overrun the failsafe
    expect(c.tick(3040 + 7999).veil).toBe(true);
    expect(c.tick(3040 + 8000)).toEqual(OFF);
  });

  it("leaving mid-door cancels it: no veil", () => {
    const c = entered();
    c.setRoute(null, 2000);
    for (const now of [2000, 3040, 4000]) expect(c.tick(now)).toEqual(OFF);
  });

  it("is ignored while a hop runs, while the door already runs, and when the stage is off", () => {
    const c = createStageController();
    c.setRoute(2, 0);
    c.setRoute(3, 100); // exit 100..240, hop 2->3 240..1940
    c.enter(150);
    c.enter(1000);
    for (let now = 150; now < 1940; now += 10) expect(c.tick(now)).toMatchObject({ door: null, veil: false });
    expect(c.tick(1940)).toEqual(inRoom3({ copy: "visible" }));

    c.enter(2000); // door 2140..4040
    c.enter(2500);
    expect(c.tick(2140 + 950).door).toEqual({ t: 0.5 });
    expect(c.tick(4040).veil).toBe(true);

    const off = createStageController();
    off.enter(0);
    expect(off.tick(5000)).toEqual(OFF);
  });

  it("answers how to go in: 'door' when the shot starts, null when ignored (the caller waits for the veil or does nothing)", () => {
    const c = createStageController();
    expect(c.enter(0)).toBeNull(); // stage off
    c.setRoute(3, 0);
    expect(c.enter(1000)).toBe("door");
    expect(c.enter(1500)).toBeNull(); // already entering
  });

  it("fade mode: no door and no veil, the room stays idle and the caller pushes at once ('now')", () => {
    const c = createStageController({ mode: () => "fade" });
    c.setRoute(3, 0);
    expect(c.enter(1000)).toBe("now");
    for (let now = 1000; now <= 12000; now += 10) expect(c.tick(now)).toEqual(inRoom3({ copy: "visible" }));
    c.setRoute(null, 1100);
    expect(c.tick(1100)).toEqual(OFF);
  });
});
