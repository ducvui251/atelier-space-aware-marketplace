export type StageView = {
  room: number | null; // base still; null = stage off
  hop: { outer: number; inner: number; t: number } | null; // outer = lower index; t 0..1 along outer→inner (reverse travel plays t 1→0)
  crossfade: { from: number; to: number; t: number } | null;
  copy: "visible" | "hidden";
  copyRoom: number | null;
  door: { t: number } | null; // the exhibition door shot (outer room 3, light inner); Task 9
  veil: boolean; // white-out after the door shot; Task 9
};

export type StageOptions = {
  exitMs?: number;
  hopMs?: number;
  chainHopMs?: number;
  arriveMs?: number; // the component runs the arrival; listed so all timings share one options type
  fadeMs?: number;
  failsafeMs?: number;
  mode?: () => "full" | "fade";
};

// One leg of a trip: "exit" waits in `from` while the copy leaves; "hop" walks through one arch; "fade" cross-fades.
type Segment = { kind: "exit" | "hop" | "fade"; from: number; to: number; ms: number };

const OFF: StageView = { room: null, hop: null, crossfade: null, copy: "hidden", copyRoom: null, door: null, veil: false };

export function createStageController({
  exitMs = 140,
  hopMs = 1700,
  chainHopMs = 900,
  fadeMs = 200,
  failsafeMs = 8000,
  mode = () => "full",
}: StageOptions = {}): {
  setRoute(room: number | null, now: number): void;
  enter(now: number): void;
  tick(now: number): StageView;
} {
  let target: number | null = null; // where the camera ends up
  let copyRoom: number | null = null; // the room whose copy stays up (hidden) while travelling
  let segments: Segment[] = [];
  let segmentStart = 0; // when segments[0] started
  let travelStart = 0;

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
    const step = to > from ? 1 : -1;
    const count = Math.abs(to - from);
    const ms = count === 1 ? hopMs : chainHopMs;
    return Array.from({ length: count }, (_, i) => ({ kind: "hop", from: from + i * step, to: from + (i + 1) * step, ms }));
  }

  return {
    setRoute(room, now) {
      if (room === target) return;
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
    enter() {}, // the door shot; Task 9 implements it
    tick(now) {
      if (target === null) return OFF;
      const at = locate(now);
      if (!at) return { room: target, hop: null, crossfade: null, copy: "visible", copyRoom: target, door: null, veil: false };
      const { seg, p } = at;
      const forward = seg.to > seg.from;
      return {
        room: seg.from,
        hop: seg.kind === "hop" ? { outer: forward ? seg.from : seg.to, inner: forward ? seg.to : seg.from, t: forward ? p : 1 - p } : null,
        crossfade: seg.kind === "fade" ? { from: seg.from, to: seg.to, t: p } : null,
        copy: "hidden",
        copyRoom,
        door: null,
        veil: false,
      };
    },
  };
}
