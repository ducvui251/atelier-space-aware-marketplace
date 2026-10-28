import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import { createDefaultScene } from "@/components/exhibition-editor/editor-state";

export type ExhibitionKind = "individual" | "public";

/**
 * Makes an empty draft exhibition (a curated one, or a group one that verified artists fill) and says where its editor
 * lives. `post` is the browser's JSON poster; a failure is left for the caller to show.
 */
export async function createExhibitionDraft(
  type: ExhibitionKind,
  post: (url: string, body: string) => Promise<{ id: string }>,
): Promise<{ id: string; editorPath: string }> {
  const exhibition = await post(
    "/api/exhibitions",
    JSON.stringify({
      type,
      title: type === "public" ? "Untitled group exhibition" : "Untitled exhibition",
      slug: `draft-${crypto.randomUUID()}`,
      roomTemplateId: EXHIBITION_BUILDER_ROOM_TEMPLATE_ID,
      scene: createDefaultScene(),
    }),
  );
  return { id: exhibition.id, editorPath: `/exhibitions/manage/${encodeURIComponent(exhibition.id)}` };
}
