"use client";

import { Minus, Plus } from "lucide-react";
import { MAX_EXHIBITION_LEVELS, type ExhibitionSceneLevel } from "@atelier/contracts";

export function LevelControls({
  levels,
  activeLevelId,
  onSelect,
  onAdd,
  onRemove,
}: {
  levels: ExhibitionSceneLevel[];
  activeLevelId: string;
  onSelect: (levelId: string) => void;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const activeIndex = levels.findIndex((level) => level.id === activeLevelId);
  const canAdd = levels.length < MAX_EXHIBITION_LEVELS;

  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <p className="text-body-sm font-medium text-foreground">Add levels</p>
      <p className="mt-1 text-caption text-muted-foreground">All floors stay visible. Up to 5 extra levels.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Select level to edit">
        {levels.map((level, index) => {
          const selected = level.id === activeLevelId;
          return (
            <button
              key={level.id}
              type="button"
              aria-label={`Select ${index === 0 ? "ground floor" : `level ${index}`}`}
              aria-pressed={selected}
              title={level.name}
              onClick={() => onSelect(level.id)}
              className={`grid size-9 place-items-center rounded-full border text-caption font-medium ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted"}`}
            >
              {index === 0 ? "GF" : index}
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Add level"
          title={canAdd ? "Add level" : "Maximum of 5 extra levels"}
          disabled={!canAdd}
          onClick={onAdd}
          className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${levels[activeIndex]?.name ?? "selected level"}`}
          title="Remove selected level"
          disabled={activeIndex <= 0}
          onClick={onRemove}
          className="grid size-9 place-items-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus className="size-4" />
        </button>
      </div>
    </div>
  );
}
