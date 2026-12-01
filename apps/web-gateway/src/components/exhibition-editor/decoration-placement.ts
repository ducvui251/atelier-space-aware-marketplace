import type { ExhibitionDecorationKind, ExhibitionSceneDecoration } from "@atelier/contracts";

const clampToWorkspace = (value: number) => Math.max(-25, Math.min(25, value));

/** A new prop standing on the clicked floor point. */
export function decorationAt(kind: ExhibitionDecorationKind, levelId: string, point: [number, number], id: string): ExhibitionSceneDecoration {
  return { id, levelId, kind, position: [clampToWorkspace(point[0]), clampToWorkspace(point[1])], rotationY: 0 };
}
