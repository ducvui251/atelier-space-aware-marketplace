"use client";

import type { ExhibitionSceneDecoration, ExhibitionSceneLevel } from "@atelier/contracts";
import { DecorModel } from "../DecorModel";
import { DECORATION_CATALOG } from "./decoration-catalog";

/**
 * The props the artist placed, each standing on its level. Models suspend while loading, so the caller picks the
 * boundary. Without `onSelect` they have no pointer handlers and clicks pass through to what is behind them. With it,
 * a left press stops at the prop, so the wall or floor behind never receives it.
 */
export function PlacedDecorations({ decorations = [], levels = [], onSelect }: { decorations?: ExhibitionSceneDecoration[]; levels?: ExhibitionSceneLevel[]; onSelect?: (id: string) => void }) {
  return <group name="Placed exhibition decorations">
    {decorations.map((decoration) => {
      const level = levels.find((item) => item.id === decoration.levelId);
      if (!level) return null;
      const { file, scale } = DECORATION_CATALOG[decoration.kind];
      return <group key={decoration.id} position={[decoration.position[0], level.elevation, decoration.position[1]]} rotation={[0, decoration.rotationY, 0]}
        onClick={onSelect ? (event) => {
          if (event.button !== 0 || event.altKey || event.delta > 2) return;
          event.stopPropagation();
          onSelect(decoration.id);
        } : undefined}
        onPointerDown={onSelect ? (event) => { if (event.button === 0 && !event.altKey) event.stopPropagation(); } : undefined}>
        <DecorModel file={file} position={[0, 0]} scale={scale} />
      </group>;
    })}
  </group>;
}
