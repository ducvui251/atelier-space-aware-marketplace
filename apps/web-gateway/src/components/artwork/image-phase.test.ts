import { expect, it } from "vitest";
import { phaseAfter } from "./image-phase";

it("a picture already complete when the page appears is never hidden", () => {
  expect(phaseAfter("complete", "shown")).toBe("shown");
});

it("a picture still downloading is hidden, then fades in when it arrives", () => {
  const waiting = phaseAfter("pending", "shown");
  expect(waiting).toBe("waiting");
  expect(phaseAfter("loaded", waiting)).toBe("fading");
});

it("a load event for a picture that was never hidden changes nothing", () => {
  expect(phaseAfter("loaded", "shown")).toBe("shown");
  expect(phaseAfter("loaded", "fading")).toBe("fading");
});

it("a picture that fails to load is shown (its alt text and broken-image mark), never left invisible", () => {
  expect(phaseAfter("failed", "waiting")).toBe("shown");
});

it("a hidden picture that turns out to be complete (it finished between the check and the render, or the source flipped back to a cached one) fades in", () => {
  expect(phaseAfter("complete", "waiting")).toBe("fading");
});

it("a new source that is slow hides the picture again, even after a fade", () => {
  expect(phaseAfter("pending", "fading")).toBe("waiting");
});

it("the source flipping A (cached) -> B (slow) -> A (cached) ends visible, not stuck", () => {
  let phase = phaseAfter("pending", "shown"); // B is slow
  phase = phaseAfter("complete", phase); // back to A, which is complete; no load event will come for it
  expect(phase).not.toBe("waiting");
});
