import { expect, it } from "vitest";
import { CreateExhibitionBuilderRequestSchema, ExhibitionContributionRequestSchema, UpdateExhibitionBuilderRequestSchema, UpdateExhibitionRequestSchema } from "./v1";

it("supports group drafts before theme selection and preserves theme updates across both APIs", () => {
  expect(CreateExhibitionBuilderRequestSchema.safeParse({ type: "public", title: "Group draft", slug: "group-draft", roomTemplateId: "the-picture-gallery" }).success).toBe(true);
  expect(UpdateExhibitionBuilderRequestSchema.parse({ themeStyle: " Oil Painting " })).toEqual({ themeStyle: "Oil Painting" });
  expect(UpdateExhibitionRequestSchema.parse({ requesterId: "00000000-0000-4000-8000-000000000001", requesterRole: "admin", themeStyle: "Oil Painting" })).toHaveProperty("themeStyle", "Oil Painting");
  expect(UpdateExhibitionBuilderRequestSchema.safeParse({ themeStyle: " " }).success).toBe(false);
});

const placementId = "00000000-0000-4000-8000-000000000001";
it("requires a stable removal reason and limits notes", () => {
  expect(ExhibitionContributionRequestSchema.safeParse({ action: "remove", placementId }).success).toBe(false);
  expect(ExhibitionContributionRequestSchema.safeParse({ action: "remove", placementId, reasonCode: "other" }).success).toBe(false);
  for (const reasonCode of ["UNSUITABLE_POSITION", "UNSUITABLE_ARTWORK"]) {
    expect(ExhibitionContributionRequestSchema.safeParse({ action: "remove", placementId, reasonCode, note: "Review" }).success).toBe(true);
    expect(ExhibitionContributionRequestSchema.safeParse({ action: "remove", placementId, reasonCode, note: "x".repeat(2001) }).success).toBe(false);
  }
});
it("accepts only slot and artwork identity for placement and atomic replacement", () => {
  expect(ExhibitionContributionRequestSchema.parse({ action: "place", slotId: "premade-the-picture-gallery-0", artworkId: placementId, positionX: 999 })).not.toHaveProperty("positionX");
  expect(ExhibitionContributionRequestSchema.safeParse({ action: "place", slotId: "premade-the-picture-gallery-0", artworkId: placementId, placementId }).success).toBe(true);
  expect(ExhibitionContributionRequestSchema.safeParse({ action: "place", artworkId: placementId }).success).toBe(false);
});
