"use client";

import { HelpCircle, Lightbulb, LightbulbOff, List, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hintText } from "./viewer-input";

interface ViewerHudProps {
  title: string;
  count: number;
  onExit: () => void;
  immersive: boolean;
  onToggleImmersive: () => void;
  hintVisible: boolean;
  onToggleHint: () => void;
  coarsePointer: boolean;
  onOpenWorks: () => void;
  lightsOn: boolean;
  onToggleLights: () => void;
  lightIntensity: number;
  onLightIntensityChange: (intensity: number) => void;
}

/**
 * The quiet overlay on the 3D view: title and Exit on top, three icon buttons bottom-left, and a
 * one-line hint above them. Everything outside the controls ignores pointer events so the room
 * stays draggable underneath.
 */
export function ViewerHud({ title, count, onExit, immersive, onToggleImmersive, hintVisible, onToggleHint, coarsePointer, onOpenWorks, lightsOn, onToggleLights, lightIntensity, onLightIntensityChange }: ViewerHudProps) {
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-3 rounded-md border border-border bg-surface/95 px-4 py-2 shadow-sm">
          <p className="truncate text-body-sm font-medium text-foreground">{title}</p>
          <span className="shrink-0 text-caption text-muted-foreground">{count} {count === 1 ? "artwork" : "artworks"}</span>
        </div>
        <Button variant="outline" onClick={onExit} className="pointer-events-auto shrink-0 bg-surface hover:bg-muted">
          <X /> Exit
        </Button>
      </div>

      {hintVisible ? (
        <p role="status" className="pointer-events-none absolute inset-x-4 bottom-36 mx-auto w-fit max-w-full rounded-md border border-border bg-surface/95 px-3 py-2 text-center text-caption text-foreground shadow-sm">
          {hintText(coarsePointer, immersive)}
        </p>
      ) : null}

      <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Works" title="Works" onClick={onOpenWorks} className="pointer-events-auto bg-surface hover:bg-muted"><List /></Button>
        <Button variant="outline" size="icon" aria-label="Controls" title="Controls" aria-pressed={hintVisible} onClick={onToggleHint} className="pointer-events-auto bg-surface hover:bg-muted"><HelpCircle /></Button>
        {coarsePointer ? null : (
          <Button variant="outline" size="icon" aria-label="Immersive" title="Immersive (capture the mouse)" aria-pressed={immersive} onClick={onToggleImmersive} className="pointer-events-auto bg-surface hover:bg-muted"><Maximize2 /></Button>
        )}
      </div>

      {/* Stacked above the site's music button, whose slider opens to the left. */}
      <div className="group absolute bottom-[4.5rem] right-4 flex flex-row-reverse items-center rounded-md border border-transparent transition-colors hover:border-border hover:bg-surface focus-within:border-border focus-within:bg-surface">
        <Button variant="outline" size="icon" aria-label="Point lights" title={lightsOn ? "Turn point lights off" : "Turn point lights on"} aria-pressed={lightsOn} onClick={(event) => { event.currentTarget.focus(); onToggleLights(); }} className="shrink-0 bg-surface hover:bg-muted">
          {lightsOn ? <Lightbulb /> : <LightbulbOff />}
        </Button>
        <label className="invisible grid w-0 min-w-0 gap-1 overflow-hidden whitespace-nowrap text-caption text-foreground opacity-0 transition-[width,opacity] duration-150 group-hover:visible group-hover:w-36 group-hover:px-2 group-hover:opacity-100 group-focus-within:visible group-focus-within:w-36 group-focus-within:px-2 group-focus-within:opacity-100">
          <span className="flex justify-between gap-3">
            Light intensity <span aria-hidden="true">{lightIntensity}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={lightIntensity}
            aria-valuetext={`${lightIntensity}%`}
            onKeyDown={(event) => event.stopPropagation()}
            onChange={(event) => onLightIntensityChange(event.currentTarget.valueAsNumber)}
            className="w-full"
          />
        </label>
      </div>
    </>
  );
}
