"use client";

import { HelpCircle, Lightbulb, LightbulbOff, List, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RevealRangeControl } from "@/components/ui/reveal-range-control";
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
      <RevealRangeControl
        className="absolute bottom-14 right-2 sm:bottom-[4.5rem] sm:right-4"
        showRangeOnMobile
        range={{
          min: 0,
          max: 100,
          value: lightIntensity,
          "aria-label": "Light intensity",
          "aria-valuetext": `${lightIntensity}%`,
          onKeyDown: (event) => event.stopPropagation(),
          onChange: (event) => onLightIntensityChange(event.currentTarget.valueAsNumber),
        }}
        button={{
          "aria-label": "Gallery lights",
          title: lightsOn ? "Turn gallery lights off" : "Turn gallery lights on",
          "aria-pressed": lightsOn,
          onClick: (event) => {
            event.currentTarget.focus();
            onToggleLights();
          },
        }}
        icon={lightsOn ? <Lightbulb aria-hidden className="size-5" /> : <LightbulbOff aria-hidden className="size-5" />}
      />
    </>
  );
}
