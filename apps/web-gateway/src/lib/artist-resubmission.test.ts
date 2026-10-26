import { describe, expect, it } from "vitest";
import { resubmissionNote } from "./artist-resubmission";

describe("resubmissionNote", () => {
  it("is empty for an artist who never sent a profile back", () => {
    expect(resubmissionNote({})).toBeUndefined();
    expect(resubmissionNote({ verificationNote: "old reason" })).toBeUndefined();
  });

  it("gives the artist's message and the earlier rejection reason together", () => {
    expect(resubmissionNote({ resubmissionMessage: "Fixed the link", verificationNote: "Broken portfolio" })).toBe("Resubmitted: “Fixed the link” · Earlier reason: Broken portfolio");
  });

  it("copes with a missing earlier reason", () => {
    expect(resubmissionNote({ resubmissionMessage: "Fixed the link" })).toBe("Resubmitted: “Fixed the link”");
  });
});
