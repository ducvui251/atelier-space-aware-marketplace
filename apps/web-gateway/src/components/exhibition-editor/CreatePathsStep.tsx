"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, MapPin, Move3D, Pencil, Plus, RotateCw, Trash2, Upload, X } from "lucide-react";
import { DEFAULT_GUIDED_CAMERA_HEIGHT, MIN_GUIDED_CAMERA_HEIGHT, MAX_GUIDED_CAMERA_HEIGHT, type ExhibitionSceneLevel, type ExhibitionViewerSpawn, type ExhibitionSceneGuidedPath, type ExhibitionSceneGuidedPoint } from "@atelier/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CreatePathsStepProps {
  tab: "spawn" | "paths";
  onTabChange: (tab: "spawn" | "paths") => void;
  spawn?: ExhibitionViewerSpawn;
  spawnSelected: boolean;
  placingSpawn: boolean;
  spawnError: string | null;
  levels: ExhibitionSceneLevel[];
  onSelectLevel: (levelId: string) => void;
  onSelectSpawn: (mode: "translate" | "rotate") => void;
  onPlaceSpawn: () => void;
  onUpdateSpawn: (spawn: ExhibitionViewerSpawn | undefined) => void;
  exhibitionId: string;
  paths: ExhibitionSceneGuidedPath[];
  levelId: string;
  selectedPathId: string | null;
  selectedPointId: string | null;
  cameraMode: "translate" | "rotate";
  onRotatePoint: (pointId: string) => void;
  cameraHeightPreview?: { pointId: string; height: number } | null;
  placementTarget: { pathId: string; pointId: string } | null;
  onSelectPath: (pathId: string) => void;
  onCreatePath: (path: ExhibitionSceneGuidedPath) => void;
  onUpdatePath: (pathId: string, patch: Partial<Pick<ExhibitionSceneGuidedPath, "title" | "visible">>) => void;
  onDeletePath: (pathId: string) => void;
  onCreatePoint: (pathId: string, point: ExhibitionSceneGuidedPoint) => void;
  onUpdatePoint: (pathId: string, pointId: string, patch: Partial<ExhibitionSceneGuidedPoint>) => void;
  onDeletePoint: (pathId: string, pointId: string) => void;
  onSelectPoint: (pointId: string) => void;
  onRequestPlace: (pathId: string, pointId: string) => void;
  onCancelPlacement: () => void;
}

type PointDraft = Pick<ExhibitionSceneGuidedPoint, "title" | "description" | "order" | "audioUrl">;

function newId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
}

export function CreatePathsStep({
  tab, onTabChange, spawn, spawnSelected, placingSpawn, spawnError, levels, onSelectLevel,
  onSelectSpawn, onPlaceSpawn, onUpdateSpawn,
  exhibitionId,
  paths,
  levelId,
  selectedPathId,
  selectedPointId,
  placementTarget,
  cameraHeightPreview,
  cameraMode,
  onRotatePoint,
  onSelectPath,
  onCreatePath,
  onUpdatePath,
  onDeletePath,
  onCreatePoint,
  onUpdatePoint,
  onDeletePoint,
  onSelectPoint,
  onRequestPlace,
  onCancelPlacement,
}: CreatePathsStepProps) {
  const [editingPoint, setEditingPoint] = useState<ExhibitionSceneGuidedPoint | null>(null);
  const [draft, setDraft] = useState<PointDraft | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const levelPaths = paths.filter((path) => path.levelId === levelId);
  const currentPath = levelPaths.find((path) => path.id === selectedPathId) ?? levelPaths[0] ?? null;
  const points = [...(currentPath?.points ?? [])].sort((a, b) => a.order - b.order);
  const placedPoints = points.filter((point) => point.position !== null);
  const unplacedPoints = points.filter((point) => point.position === null);

  function selectPath(pathId: string) {
    onSelectPath(pathId);
    if (placementTarget && placementTarget.pathId !== pathId) onCancelPlacement();
  }

  useEffect(() => {
    if (!editingPoint) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !uploading) setEditingPoint(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [editingPoint, uploading]);

  function createPath() {
    const path: ExhibitionSceneGuidedPath = {
      id: newId("path"),
      title: `Path ${paths.length + 1}`,
      levelId,
      visible: true,
      points: [],
    };
    onCreatePath(path);
    selectPath(path.id);
  }

  function addPoint() {
    if (!currentPath || currentPath.points.length >= 100) return;
    const point: ExhibitionSceneGuidedPoint = {
      id: newId("point"),
      title: `Point ${currentPath.points.length + 1}`,
      order: currentPath.points.length + 1,
      visitDurationSeconds: 5,
      position: null,
    };
    onCreatePoint(currentPath.id, point);
    onRequestPlace(currentPath.id, point.id);
  }

  function editPoint(point: ExhibitionSceneGuidedPoint) {
    setEditingPoint(point);
    setDraft({
      title: point.title,
      description: point.description ?? "",
      order: point.order,
      audioUrl: point.audioUrl,
    });
    setAudioFile(null);
    setEditError(null);
  }

  async function savePoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPath || !editingPoint || !draft) return;
    setUploading(true);
    setEditError(null);
    try {
      let audioUrl = draft.audioUrl;
      if (audioFile) {
        const body = new FormData();
        body.set("file", audioFile);
        const response = await fetch(`/api/exhibitions/${encodeURIComponent(exhibitionId)}/paths/audio`, { method: "POST", body });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || typeof result.url !== "string") throw new Error(result.error ?? result.message ?? "Audio upload failed");
        audioUrl = result.url;
      }
      onUpdatePoint(currentPath.id, editingPoint.id, {
        title: draft.title.trim(),
        description: draft.description?.trim() || undefined,
        order: draft.order,
        audioUrl,
      });
      setEditingPoint(null);
      setDraft(null);
      setAudioFile(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Could not save this guided point");
    } finally {
      setUploading(false);
    }
  }

  function renderPoint(point: ExhibitionSceneGuidedPoint, placed: boolean) {
    const pendingPlacement = placementTarget?.pathId === currentPath?.id && placementTarget.pointId === point.id;
    return (
      <div key={point.id} className={`rounded-md border p-2 ${selectedPointId === point.id ? "border-foreground bg-muted" : "border-border bg-background"}`}>
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" className="grid size-6 shrink-0 place-items-center rounded-full border border-foreground bg-muted text-xs font-semibold text-foreground" aria-label={`View ${point.title}`} onClick={() => onSelectPoint(point.id)}>{point.order}</button>
          <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground" title={point.title} onClick={() => editPoint(point)}>{point.title}</button>
          <Button type="button" size="icon" className="size-7 shrink-0" variant={pendingPlacement ? "primary" : "ghost"} aria-label={pendingPlacement ? `Cancel placing ${point.title}` : `${placed ? "Move" : "Place"} ${point.title}`} title={pendingPlacement ? "Cancel placement" : placed ? "Move point" : "Place point"} aria-pressed={placed && selectedPointId === point.id && cameraMode === "translate"} onClick={() => pendingPlacement ? onCancelPlacement() : placed ? onSelectPoint(point.id) : onRequestPlace(currentPath!.id, point.id)}>
            {pendingPlacement ? <X /> : placed ? <Move3D /> : <MapPin />}
          </Button>
          {placed ? (
            <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 text-foreground aria-pressed:bg-sky-100" aria-label={`Rotate camera for ${point.title}`} title="Rotate camera" aria-pressed={selectedPointId === point.id && cameraMode === "rotate"} onClick={() => onRotatePoint(point.id)}><RotateCw /></Button>
          ) : null}
          <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label={`Edit ${point.title}`} title="Edit point" onClick={() => editPoint(point)}><Pencil /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label={`Delete ${point.title}`} title="Delete point" onClick={() => currentPath && onDeletePoint(currentPath.id, point.id)}><Trash2 /></Button>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-7 text-[11px] text-muted-foreground">
          <span className="whitespace-nowrap">Height: {(cameraHeightPreview?.pointId === point.id ? cameraHeightPreview.height : point.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT).toFixed(2)} m</span>
          <span className="whitespace-nowrap">{point.audioUrl ? "Narration attached" : "No narration"}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <nav aria-label="Create Paths tools" className="m-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["spawn", "paths"] as const).map((item) => <button key={item} type="button" aria-pressed={tab === item} onClick={() => onTabChange(item)} className={`rounded-md px-1 py-2 text-xs ${tab === item ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{item === "spawn" ? "Viewer Start" : "Guided Paths"}</button>)}
      </nav>
      {tab === "spawn" ? <div className="grid gap-4 p-4 pt-0 text-foreground">
        <div><h2 className="text-base font-semibold text-foreground">Viewer Start</h2><p className="mt-1 text-xs text-muted-foreground">Set where visitors enter and which direction they face.</p></div>
        <label className="grid gap-1 text-xs"><span>Placement floor</span><select aria-label="Viewer Start floor" className="h-10 rounded-md border border-border bg-background px-3 text-sm" value={levelId} onChange={(event) => onSelectLevel(event.target.value)}>{levels.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
        <div className="grid gap-3 rounded-lg border border-border bg-background p-3">
          <p className="text-sm font-medium">{spawn ? "Visitor entrance" : "No custom start placed"}</p>
          <p className="text-xs text-muted-foreground">{spawn ? `${levels.find((level) => level.id === spawn.levelId)?.name ?? "Floor"} · X ${spawn.position[0].toFixed(2)} m · Z ${spawn.position[1].toFixed(2)} m` : "Visitors use an automatically chosen start until you place one."}</p>
          <Button type="button" variant="outline" onClick={onPlaceSpawn}><MapPin />{placingSpawn ? "Cancel placement" : spawn ? "Place on floor" : "Create spawn point"}</Button>
          {placingSpawn ? <p className="text-xs text-foreground">Click the floor to place Viewer Start.</p> : null}
          {spawn ? <>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant={spawnSelected && cameraMode === "translate" ? "primary" : "outline"} onClick={() => onSelectSpawn("translate")}><Move3D />Move (W)</Button>
              <Button type="button" variant={spawnSelected && cameraMode === "rotate" ? "primary" : "outline"} onClick={() => onSelectSpawn("rotate")}><RotateCw />Rotate (E)</Button>
            </div>
            <label className="grid gap-1 text-xs"><span>Eye height (m)</span><Input type="number" min={MIN_GUIDED_CAMERA_HEIGHT} max={MAX_GUIDED_CAMERA_HEIGHT} step="0.1" value={cameraHeightPreview?.pointId === "viewer-start" ? cameraHeightPreview.height : spawn.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT} onChange={(event) => { const height = event.target.valueAsNumber; if (Number.isFinite(height)) onUpdateSpawn({ ...spawn, cameraHeight: Math.max(MIN_GUIDED_CAMERA_HEIGHT, Math.min(MAX_GUIDED_CAMERA_HEIGHT, height)) }); }} /></label>
            <Button type="button" variant="ghost" onClick={() => onUpdateSpawn(undefined)}><Trash2 />Remove custom start</Button>
          </> : null}
        </div>
        {spawnError ? <p role="alert" className="text-xs text-destructive-foreground">{spawnError}</p> : spawn ? <p className="text-xs text-success-foreground">Start is clear of walls and inside the floor boundary.</p> : null}
      </div> : <>
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="font-medium text-foreground">List of Paths</h2>
        <Button type="button" size="sm" onClick={createPath} disabled={paths.length >= 30}><Plus /> Path</Button>
      </div>

      <div className="space-y-2 p-2">
        {paths.filter((path) => path.levelId === levelId).map((path, index) => {
          const isSelected = path.id === currentPath?.id;
          const placedCount = path.points.filter((point) => point.position !== null).length;
          return (
            <section key={path.id} className={`overflow-hidden rounded-md border ${isSelected ? "border-foreground bg-slate-500" : "border-border bg-slate-400"}`}>
              <div className="flex min-w-0 items-center gap-2 px-2 py-2 text-white">
                <button type="button" className="grid size-6 shrink-0 place-items-center rounded bg-sky-500 text-xs font-semibold" aria-label={`Select ${path.title}`} aria-pressed={isSelected} onClick={() => selectPath(path.id)}>{index + 1}</button>
                <Input
                  key={`${path.id}:${path.title}`}
                  aria-label="Path title"
                  defaultValue={path.title}
                  className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm font-semibold text-white focus-visible:ring-white"
                  onFocus={() => selectPath(path.id)}
                  onBlur={(event) => {
                    const title = event.currentTarget.value.trim();
                    if (!title) event.currentTarget.value = path.title;
                    else if (title !== path.title) onUpdatePath(path.id, { title });
                  }}
                />
                <button type="button" className="shrink-0 text-[11px] text-slate-100" aria-label={`Open ${path.title}, ${path.points.length} points`} onClick={() => selectPath(path.id)}>{path.points.length} pt{path.points.length === 1 ? "" : "s"}</button>
                <Button type="button" size="icon" variant="ghost" aria-label={path.visible ? "Hide path" : "Show path"} className="size-7 shrink-0 text-white hover:bg-white/15" onClick={() => onUpdatePath(path.id, { visible: !path.visible })}>
                  {path.visible ? <Eye /> : <EyeOff />}
                </Button>
                <Button type="button" size="icon" variant="ghost" aria-label="Delete path" className="size-7 shrink-0 text-white hover:bg-white/15" onClick={() => onDeletePath(path.id)}><Trash2 /></Button>
              </div>
              {isSelected ? (
                <div className="space-y-2 px-2 pb-2 text-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-100">Placed ({placedCount})</span>
                    <Button type="button" size="sm" onClick={addPoint} disabled={path.points.length >= 100}><Plus /> Point</Button>
                  </div>
                  <div className="space-y-1.5">{placedPoints.length ? placedPoints.map((point) => renderPoint(point, true)) : <p className="text-xs text-slate-200">No placed points yet.</p>}</div>
                  {unplacedPoints.length > 0 ? (
                    <div>
                      <p className="mb-1 text-xs text-slate-100">Not placed ({unplacedPoints.length})</p>
                      <div className="space-y-1.5">{unplacedPoints.map((point) => renderPoint(point, false))}</div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          );
        })}
        {paths.every((path) => path.levelId !== levelId) ? <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">Create a path, then add points and place them on the canvas.</p> : null}
      </div>

      {placementTarget ? (
        <div className="sticky bottom-3 mx-3 flex items-center justify-between gap-3 rounded-md bg-slate-900/90 px-3 py-2 text-sm text-white shadow-lg">
          <span>Click the canvas to place the guided point.</span>
          <Button type="button" size="sm" variant="outline" onClick={onCancelPlacement}><X /> Cancel</Button>
        </div>
      ) : null}

      </>}

      {editingPoint && draft ? (
        <div role="dialog" aria-modal="true" aria-labelledby="guided-point-editor-title" className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !uploading) setEditingPoint(null); }}>
          <form onSubmit={(event) => void savePoint(event)} className="w-full max-w-xl space-y-4 rounded-xl border border-border bg-background p-5 text-foreground shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 id="guided-point-editor-title" className="text-xl font-semibold text-sky-500">Edit a Guided Point</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close editor" disabled={uploading} onClick={() => setEditingPoint(null)}><X /></Button>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              Guided point title <span className="text-destructive-foreground">*</span>
              <Input required maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              Description
              <textarea className="min-h-28 w-full rounded-md border border-border p-3 text-sm font-normal" maxLength={2000} placeholder="Write a short description" value={draft.description ?? ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm font-medium">Point order<Input type="number" min={1} max={100} value={draft.order} onChange={(event) => setDraft({ ...draft, order: Math.max(1, Number(event.target.value) || 1) })} /></label>
            </div>
            <div className="space-y-2 text-sm font-medium">
              <span>Audio narration</span>
              <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border-strong p-4 text-sm font-normal text-muted-foreground">
                <Upload className="size-5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{audioFile?.name ?? (draft.audioUrl ? "Replace attached audio" : "Choose MP3, WAV, or OGG (max 16 MB)")}</span>
                <input className="sr-only" type="file" accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" onChange={(event) => { const file = event.target.files?.[0] ?? null; setAudioFile(file); }} />
              </label>
              {draft.audioUrl ? <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft({ ...draft, audioUrl: undefined }); setAudioFile(null); }}>Remove attached audio</Button> : null}
            </div>
            {editError ? <p role="alert" className="text-sm text-destructive-foreground">{editError}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={uploading} onClick={() => setEditingPoint(null)}>Cancel</Button>
              <Button type="submit" disabled={uploading || !draft.title.trim()}>{uploading ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
