/**
 * A picture still downloading when the page appears is hidden and fades in on arrival. The three states and what moves
 * between them: "shown" (nothing hidden), "waiting" (hidden until it loads), "fading" (arrived, the fade plays).
 */
export type ImagePhase = "shown" | "waiting" | "fading";
/** pending/complete: what the picture looks like when it is checked; loaded/failed: its own events. */
export type ImageEvent = "pending" | "complete" | "loaded" | "failed";

export function phaseAfter(event: ImageEvent, phase: ImagePhase): ImagePhase {
  switch (event) {
    case "pending":
      return "waiting";
    case "complete":
    case "loaded":
      return phase === "waiting" ? "fading" : phase; // only a hidden picture has anything to reveal
    case "failed":
      return "shown";
  }
}
