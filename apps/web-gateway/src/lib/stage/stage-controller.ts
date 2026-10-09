export type StageView = {
  room: number | null; // base still; null = stage off
  hop: { outer: number; inner: number; t: number; rush?: { i: number; n: number; p: number } } | null; // outer = lower index; t 0..1 along outer→inner (reverse travel plays t 1→0)
  crossfade: { from: number; to: number; t: number } | null;
  copy: "visible" | "hidden";
  copyRoom: number | null;
  door: { t: number } | null; // the exhibition door shot: room 3 dollies into its door, light beyond; t 0..1
  veil: boolean; // white-out after the door shot, held until the landing route commits
};

export type StageOptions = {
  exitMs?: number;
  hopMs?: number;
  doorMs?: number;
  arriveMs?: number; // the component runs the arrival; listed so all timings share one options type
  fadeMs?: number;
  rushHopMs?: number; // a jump over several rooms flies through each one this fast, without stopping
  veilMs?: number; // the veil stays this long after the landing route commits
  failsafeMs?: number; // also caps the veil, counted from the end of the door shot
  mode?: () => "full" | "fade";
};

// One leg of a trip: "exit" waits in `from` while the copy leaves; "hop" walks through one arch; "fade" cross-fades.
type Segment = { kind: "exit" | "hop" | "fade"; from: number; to: number; ms: number; rush?: { i: number; n: number } };

const OFF: StageView = { room: null, hop: null, crossfade: null, copy: "hidden", copyRoom: null, door: null, veil: false };

export function createStageController({
  exitMs = 140,
  hopMs = 1700,
  doorMs = 1900,
  fadeMs = 200,
  rushHopMs = 100,
  veilMs = 300,
  failsafeMs = 8000,
  mode = () => "full",
}: StageOptions = {}): {
  setRoute(room: number | null, now: number): void;
  enter(now: number): "door" | "now" | null;
  tick(now: number): StageView;
} {
  let target: number | null = null; // where the camera ends up
  let copyRoom: number | null = null; // the room whose copy stays up (hidden) while travelling
  let segments: Segment[] = [];
  let segmentStart = 0; // when segments[0] started
  let travelStart = 0;
  let doorEnd: number | null = null; // when the door shot ends and the veil goes up; null = no door
  let veilEnd = 0; // when the veil comes down; the door and veil are over from then on

  // The segment playing at `now`, when it started and how far along it is; null once the trip is over.
  function locate(now: number) {
    if (now - travelStart > failsafeMs) return null;
    let start = segmentStart;
    for (const seg of segments) {
      // p < 1 by the test above; clamp the low end for a tick before a retargeted segment's start.
      if (now < start + seg.ms) return { seg, start, p: Math.max(0, (now - start) / seg.ms) };
      start += seg.ms;
    }
    return null;
  }

  function moves(from: number, to: number): Segment[] {
    if (from === to) return [];
    if (mode() === "fade") return [{ kind: "fade", from, to, ms: fadeMs }];
    // The next room along the axis is a calm walk through the arch; skipping rooms is a fast fly-through of each one.
    const step = to > from ? 1 : -1;
    const count = Math.abs(to - from);
    if (count === 1) return [{ kind: "hop", from, to, ms: hopMs }];
    return Array.from({ length: count }, (_, i) => ({ kind: "hop", from: from + i * step, to: from + (i + 1) * step, ms: rushHopMs, rush: { i, n: count } }));
  }

  return {
    setRoute(room, now) {
      if (room === target) return;
      // The door's landing route (stage off) lowers the veil veilMs later; any other change cancels the door and veil.
      if (doorEnd !== null && room === null && now >= doorEnd) veilEnd = Math.min(veilEnd, now + veilMs);
      else doorEnd = null;
      if (room === null || target === null) {
        segments = [];
      } else {
        const at = locate(now);
        if (at) {
          // Mid-trip: finish the current segment, then head straight for the newest target.
          segments = [at.seg, ...moves(at.seg.to, room)];
          segmentStart = at.start;
        } else {
          copyRoom = target;
          segments = [{ kind: "exit", from: target, to: target, ms: exitMs }, ...moves(target, room)];
          segmentStart = travelStart = now;
        }
      }
      target = room;
    },
    // "door": the shot plays and the caller navigates under the veil; "now": fade mode, no door and no veil, navigate
    // at once; null: ignored.
    enter(now) {
      if (target === null || (doorEnd !== null && now < veilEnd) || locate(now)) return null; // off, already entering, or travelling
      if (mode() === "fade") return "now";
      doorEnd = now + exitMs + doorMs;
      veilEnd = doorEnd + failsafeMs;
      return "door";
    },
    tick(now) {
      const veil = doorEnd !== null && now >= doorEnd && now < veilEnd;
      if (target === null) return veil ? { ...OFF, veil } : OFF;
      if (doorEnd !== null && now < veilEnd) {
        // The copy leaves (exitMs), the camera walks into the door (doorMs), then the veil holds the room.
        const start = doorEnd - doorMs;
        const door = now >= start && now < doorEnd ? { t: (now - start) / doorMs } : null;
        return { room: target, hop: null, crossfade: null, copy: "hidden", copyRoom: target, door, veil };
      }
      const at = locate(now);
      if (!at) return { room: target, hop: null, crossfade: null, copy: "visible", copyRoom: target, door: null, veil: false };
      const { seg, p } = at;
      const forward = seg.to > seg.from;
      return {
        room: seg.from,
        hop: seg.kind === "hop" ? { outer: forward ? seg.from : seg.to, inner: forward ? seg.to : seg.from, t: forward ? p : 1 - p, ...(seg.rush ? { rush: { ...seg.rush, p } } : {}) } : null,
        crossfade: seg.kind === "fade" ? { from: seg.from, to: seg.to, t: p } : null,
        copy: "hidden",
        copyRoom,
        door: null,
        veil: false,
      };
    },
  };
}
