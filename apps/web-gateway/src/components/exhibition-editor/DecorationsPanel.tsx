
import { DEFAULT_SPOTLIGHT_BEAM_WIDTH, MAX_SPOTLIGHT_BEAM_WIDTH, MIN_SPOTLIGHT_BEAM_WIDTH } from "@atelier/contracts";
import { useState, type ComponentProps } from "react";
import { Sun } from "lucide-react";
import { EXHIBITION_DECORATION_KINDS, MAX_EXHIBITION_DECORATIONS, type ExhibitionDecorationKind, type ExhibitionSceneDecoration, type ExhibitionSceneLight } from "@atelier/contracts";
import { DECORATION_CATALOG } from "../spatial/exhibition/decoration-catalog";
import { ColorField } from "./ColorField";

const MAX_LIGHTS = 32;
const TRANSFORM_MODES = [["translate", "Move (W)"], ["rotate", "Rotate (E)"]] as const;

type TransformMode = "translate" | "rotate";

const clampToWorkspace = (value: number) => Math.max(-25, Math.min(25, value));
/** For display only: the stored number keeps its precision until the field is edited. */
const toHundredths = (value: number) => Math.round(value * 100) / 100;
const cardClass = (active: boolean) => `flex min-w-0 flex-col items-center gap-1 rounded-lg border p-1 text-center disabled:opacity-50 ${active ? "border-foreground bg-muted" : "border-border bg-background"}`;
const cardNameClass = "w-full break-words text-[10px] leading-tight text-foreground";

function TransformToggles({ mode, onChange }: { mode: TransformMode; onChange: (mode: TransformMode) => void }) {
  return <div className="flex gap-2">{TRANSFORM_MODES.map(([value, label]) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => onChange(value)} className={`rounded border px-3 py-1 text-xs ${mode === value ? "border-foreground bg-muted font-medium text-foreground" : "border-border text-muted-foreground"}`}>{label}</button>)}</div>;
}

/**
 * A number field that keeps what is being typed until it is left. A browser reports "" for a half-typed
 * number such as "-", so showing only the stored number would wipe it. Key it by the item it edits.
 */
function DraftNumberInput({ value, onValue, ...props }: Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "onBlur"> & { value: number; onValue: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...props}
      type="number"
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        const next = event.currentTarget.valueAsNumber;
        if (Number.isFinite(next)) onValue(next);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** The Decorations tab: preview cards to place lights and props, then an editor for each one on this level. */
export function DecorationsPanel({
  lights, levelId, onLightsChange, placingLight, onPlacingLightChange, selectedLightId, onSelectedLightChange,
  decorations, onDecorationsChange, placingDecoration, onPlacingDecorationChange, selectedDecorationId, onSelectedDecorationChange, decorationTransformMode, onDecorationTransformModeChange,
}: {
  /** Lights and decorations of every level: the limits count them all, the lists show `levelId` only. */
  lights: ExhibitionSceneLight[];
  levelId: string;
  onLightsChange: (lights: ExhibitionSceneLight[]) => void;
  placingLight: boolean;
  onPlacingLightChange: (placing: boolean) => void;
  selectedLightId: string | null;
  onSelectedLightChange: (id: string | null) => void;
  decorations: ExhibitionSceneDecoration[];
  onDecorationsChange: (decorations: ExhibitionSceneDecoration[]) => void;
  placingDecoration: ExhibitionDecorationKind | null;
  onPlacingDecorationChange: (kind: ExhibitionDecorationKind | null) => void;
  selectedDecorationId: string | null;
  onSelectedDecorationChange: (id: string | null) => void;
  decorationTransformMode: TransformMode;
  onDecorationTransformModeChange: (mode: TransformMode) => void;
}) {
  const lightsFull = lights.length >= MAX_LIGHTS;
  const decorationsFull = decorations.length >= MAX_EXHIBITION_DECORATIONS;

  // Only one thing is ever being placed or selected, so a click in the room cannot do two things.
  function startPlacing(light: boolean, decoration: ExhibitionDecorationKind | null) {
    onPlacingLightChange(light);
    onPlacingDecorationChange(decoration);
    onSelectedLightChange(null);
    onSelectedDecorationChange(null);
  }
  function select(lightId: string | null, decorationId: string | null) {
    onPlacingLightChange(false);
    onPlacingDecorationChange(null);
    onSelectedLightChange(lightId);
    onSelectedDecorationChange(decorationId);
  }
  function changeLight(id: string, patch: Partial<ExhibitionSceneLight>) {
    onLightsChange(lights.map((light) => light.id === id ? { ...light, ...patch } : light));
  }
  function changeDecoration(id: string, patch: Partial<ExhibitionSceneDecoration>) {
    onDecorationsChange(decorations.map((decoration) => decoration.id === id ? { ...decoration, ...patch } : decoration));
  }

  return (
    <div className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">Decorations</h2>
        <p className="mt-1 text-xs text-muted-foreground">Choose an item, then click to place it: lights go on a wall, objects on the floor. Select a placed item to move it; objects can also be rotated.</p>
      </div>
      {/* Scrolls on its own so the list of placed items stays within reach. */}
      <div className="max-h-80 overflow-y-auto">
        <div className="grid grid-cols-5 gap-1.5">
          <button type="button" title="Invisible spotlight" disabled={lightsFull} aria-pressed={placingLight} onClick={() => startPlacing(!placingLight, null)} className={cardClass(placingLight)}>
            <span className="grid aspect-square w-full place-items-center"><Sun className="size-7 text-muted-foreground" strokeWidth={1.6} /></span>
            <span className={cardNameClass}>Spotlight</span>
          </button>
          {EXHIBITION_DECORATION_KINDS.map((kind) => (
            <button key={kind} type="button" disabled={decorationsFull} aria-pressed={placingDecoration === kind} onClick={() => startPlacing(false, placingDecoration === kind ? null : kind)} className={cardClass(placingDecoration === kind)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- small static preview */}
              <img src={DECORATION_CATALOG[kind].preview} alt="" loading="lazy" className="aspect-square w-full object-contain" />
              <span className={cardNameClass}>{DECORATION_CATALOG[kind].name}</span>
            </button>
          ))}
        </div>
      </div>
      {lightsFull ? <p className="text-xs text-muted-foreground">Maximum {MAX_LIGHTS} lights per exhibition.</p> : null}
      {decorationsFull ? <p className="text-xs text-muted-foreground">Maximum {MAX_EXHIBITION_DECORATIONS} decorations per exhibition.</p> : null}

      {lights.filter((light) => light.levelId === levelId).map((light, index) => (
        <div key={light.id} className="grid gap-3 rounded-lg border border-border bg-background p-3">
          <div className="flex items-center justify-between">
            <button type="button" aria-pressed={selectedLightId === light.id} onClick={() => select(light.id, null)} className="text-left text-sm font-medium text-foreground">Spotlight {index + 1}{selectedLightId === light.id ? " (selected)" : ""}</button>
            <button type="button" onClick={() => { onLightsChange(lights.filter((item) => item.id !== light.id)); if (selectedLightId === light.id) onSelectedLightChange(null); }} className="text-xs text-destructive">Remove</button>
          </div>
          <div className="grid grid-cols-3 gap-2">{(["X", "Height", "Z"] as const).map((label, axis) => <label key={label} className="grid gap-1 text-xs text-muted-foreground">{label} (m)<DraftNumberInput key={`${light.id}-${label}`} aria-label={`${label} (m)`} step="0.1" min={axis === 1 ? 0 : -25} max={axis === 1 ? 20 : 25} value={light.position[axis]} onValue={(value) => { const position: [number, number, number] = [...light.position]; position[axis] = Math.max(axis === 1 ? 0 : -25, Math.min(axis === 1 ? 20 : 25, value)); changeLight(light.id, { position }); }} className="w-full rounded border border-border bg-background p-1 text-sm text-foreground" /></label>)}</div>
          <ColorField label="Light color" value={light.color} onChange={(color) => changeLight(light.id, { color })} />
          <label className="grid gap-1 text-xs text-muted-foreground">Intensity<input type="range" min="0" max="50" step="0.5" value={light.intensity} onChange={(event) => changeLight(light.id, { intensity: Number(event.target.value) })} /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">Range: {light.distance} m<input type="range" min="0.5" max="30" step="0.5" value={light.distance} onChange={(event) => changeLight(light.id, { distance: Number(event.target.value) })} /></label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            Beam width: {light.beamWidth ?? DEFAULT_SPOTLIGHT_BEAM_WIDTH}?
            <input
              type="range"
              min={MIN_SPOTLIGHT_BEAM_WIDTH}
              max={MAX_SPOTLIGHT_BEAM_WIDTH}
              value={light.beamWidth ?? DEFAULT_SPOTLIGHT_BEAM_WIDTH}
              onChange={(event) => changeLight(light.id, { beamWidth: Number(event.target.value) })}
            />
          </label>
          <p className="text-xs text-muted-foreground">Beam width changes the illuminated area. The yellow guide shows the beam and its range.</p>
        </div>
      ))}

      {decorations.filter((decoration) => decoration.levelId === levelId).map((decoration, index) => {
        const selected = selectedDecorationId === decoration.id;
        const fields = [
          { label: "X (m)", step: "0.1", value: toHundredths(decoration.position[0]), patch: (value: number) => ({ position: [clampToWorkspace(value), decoration.position[1]] as [number, number] }) },
          { label: "Z (m)", step: "0.1", value: toHundredths(decoration.position[1]), patch: (value: number) => ({ position: [decoration.position[0], clampToWorkspace(value)] as [number, number] }) },
          // Shown in degrees, stored in radians.
          { label: "Rotation (°)", step: "1", value: toHundredths(decoration.rotationY * 180 / Math.PI), patch: (value: number) => ({ rotationY: value * Math.PI / 180 }) },
        ];
        return (
          <div key={decoration.id} className="grid gap-3 rounded-lg border border-border bg-background p-3">
            <div className="flex items-center justify-between">
              <button type="button" aria-pressed={selected} onClick={() => select(null, decoration.id)} className="text-left text-sm font-medium text-foreground">{DECORATION_CATALOG[decoration.kind].name} {index + 1}{selected ? " (selected)" : ""}</button>
              <button type="button" onClick={() => { onDecorationsChange(decorations.filter((item) => item.id !== decoration.id)); if (selected) onSelectedDecorationChange(null); }} className="text-xs text-destructive">Remove</button>
            </div>
            {selected ? (
              <>
                <TransformToggles mode={decorationTransformMode} onChange={onDecorationTransformModeChange} />
                <div className="grid grid-cols-3 gap-2">{fields.map((field) => <label key={field.label} className="grid gap-1 text-xs text-muted-foreground">{field.label}<DraftNumberInput key={`${decoration.id}-${field.label}`} step={field.step} aria-label={field.label} value={field.value} onValue={(value) => changeDecoration(decoration.id, field.patch(value))} className="w-full rounded border border-border bg-background p-1 text-sm text-foreground" /></label>)}</div>
              </>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
