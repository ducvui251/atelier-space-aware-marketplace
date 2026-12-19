import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import { createDefaultScene } from "@/components/exhibition-editor/editor-state";

import { aiFillModeFor, type exhibitionTypeOptions } from "./private-group-ui";

export type NewExhibitionType = typeof exhibitionTypeOptions[number]["type"];
export type NewExhibitionContent = "regular" | "ai";

/**
 * Makes an empty draft exhibition (a curated one, or a group one that verified artists fill) and says where its editor
 * lives. `post` is the browser's JSON poster; a failure is left for the caller to show.
 */
export async function createExhibitionDraft(
  type: NewExhibitionType,
  post: (url: string, body: string) => Promise<{ id: string }>,
  content: NewExhibitionContent = "regular",
): Promise<{ id: string; editorPath: string }> {
  const fillMode = content === "ai" ? aiFillModeFor(type) : null;
  const label = type === "individual" ? "exhibition" : "group exhibition";
  const exhibition = await post(
    "/api/exhibitions",
    JSON.stringify({
      type,
      ...(fillMode ? { contentKind: "ai", fillMode } : {}),
      title: `Untitled ${fillMode ? "AI " : ""}${label}`,
      slug: `draft-${crypto.randomUUID()}`,
      roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID,
      scene: createDefaultScene(),
    }),
  );
  return { id: exhibition.id, editorPath: `/exhibitions/manage/${encodeURIComponent(exhibition.id)}` };
}
