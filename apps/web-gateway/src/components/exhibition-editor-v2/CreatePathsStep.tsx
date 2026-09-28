"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, MapPin, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import type { ExhibitionSceneGuidedPath, ExhibitionSceneGuidedPoint } from "@atelier/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CreatePathsStepProps {
  exhibitionId: string;
  paths: ExhibitionSceneGuidedPath[];
  levelId: string;
  selectedPathId: string | null;
  placementTarget: { pathId: string; pointId: string } | null;
  onSelectPath: (pathId: string) => void;
  onCreatePath: (path: ExhibitionSceneGuidedPath) => void;
  onUpdatePath: (pathId: string, patch: Partial<Pick<ExhibitionSceneGuidedPath, "title" | "visible">>) => void;
  onDeletePath: (pathId: string) => void;
  onCreatePoint: (pathId: string, point: ExhibitionSceneGuidedPoint) => void;
  onUpdatePoint: (pathId: string, pointId: string, patch: Partial<ExhibitionSceneGuidedPoint>) => void;
  onDeletePoint: (pathId: string, pointId: string) => void;
  onRequestPlace: (pathId: string, pointId: string) => void;
  onCancelPlacement: () => void;
}

type PointDraft = Pick<ExhibitionSceneGuidedPoint, "title" | "description" | "order" | "visitDurationSeconds" | "audioUrl">;

function newId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
}

function durationLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function CreatePathsStep({
  exhibitionId,
  paths,
  levelId,
  selectedPathId,
  placementTarget,
  onSelectPath,
  onCreatePath,
  onUpdatePath,
  onDeletePath,
  onCreatePoint,
  onUpdatePoint,
  onDeletePoint,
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
      visitDurationSeconds: point.visitDurationSeconds,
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
        visitDurationSeconds: draft.visitDurationSeconds,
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
      <div key={point.id} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white p-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full border border-sky-300 bg-sky-50 text-xs font-semibold text-sky-700">{point.order}</span>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => editPoint(point)}>
          <span className="block truncate text-sm font-medium text-slate-800">{point.title}</span>
          <span className="text-xs text-slate-500">{durationLabel(point.visitDurationSeconds)}{point.audioUrl ? " · audio" : ""}</span>
        </button>
        <Button type="button" size="sm" variant={pendingPlacement ? "primary" : "outline"} onClick={() => pendingPlacement ? onCancelPlacement() : onRequestPlace(currentPath!.id, point.id)}>
          <MapPin /> {pendingPlacement ? "Cancel" : placed ? "Move" : "Place"}
        </Button>
        <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${point.title}`} onClick={() => editPoint(point)}><Pencil /></Button>
        <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${point.title}`} onClick={() => currentPath && onDeletePoint(currentPath.id, point.id)}><Trash2 /></Button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-medium text-slate-800">List of Paths</h2>
        <Button type="button" size="sm" onClick={createPath} disabled={paths.length >= 30}><Plus /> Path</Button>
      </div>

      <div className="space-y-3 p-3">
        {paths.filter((path) => path.levelId === levelId).map((path, index) => {
          const isSelected = path.id === currentPath?.id;
          const pathDuration = path.points.reduce((total, point) => total + point.visitDurationSeconds, 0);
          const placedCount = path.points.filter((point) => point.position !== null).length;
          return (
            <section key={path.id} className={`overflow-hidden rounded-md border ${isSelected ? "border-sky-400 bg-slate-500" : "border-slate-300 bg-slate-400"}`}>
              <div className="flex min-w-0 items-center gap-2 px-2 py-2 text-white">
                <span className="grid size-6 shrink-0 place-items-center rounded bg-sky-500 text-xs font-semibold">{index + 1}</span>
                <Input
                  key={`${path.id}:${path.title}`}
                  aria-label="Path title"
                  defaultValue={path.title}
                  className="h-8 min-w-0 border-0 bg-transparent px-1 font-semibold text-white focus-visible:ring-white"
                  onFocus={() => selectPath(path.id)}
                  onBlur={(event) => {
                    const title = event.currentTarget.value.trim();
                    if (!title) event.currentTarget.value = path.title;
                    else if (title !== path.title) onUpdatePath(path.id, { title });
                  }}
                />
                <Button type="button" size="icon" variant="ghost" aria-label={path.visible ? "Hide path" : "Show path"} className="text-white hover:bg-white/15" onClick={() => onUpdatePath(path.id, { visible: !path.visible })}>
                  {path.visible ? <Eye /> : <EyeOff />}
                </Button>
                <Button type="button" size="icon" variant="ghost" aria-label="Delete path" className="text-white hover:bg-white/15" onClick={() => onDeletePath(path.id)}><Trash2 /></Button>
              </div>
              <button type="button" className="flex w-full items-center justify-between bg-slate-500 px-3 py-2 text-left text-sm text-white" onClick={() => selectPath(path.id)}>
                <span>{durationLabel(pathDuration)} · {path.points.length} {path.points.length === 1 ? "point" : "points"}</span>
                <span>{isSelected ? "Selected" : "Open"}</span>
              </button>
              {isSelected ? (
                <div className="space-y-4 p-3 text-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-100">Placed ({placedCount})</span>
                    <Button type="button" size="sm" onClick={addPoint} disabled={path.points.length >= 100}><Plus /> Point</Button>
                  </div>
                  <div className="space-y-2">{placedPoints.length ? placedPoints.map((point) => renderPoint(point, true)) : <p className="text-xs text-slate-200">No placed points yet.</p>}</div>
                  <div>
                    <p className="mb-2 text-xs text-slate-100">Not Placed ({unplacedPoints.length})</p>
                    <div className="space-y-2">{unplacedPoints.length ? unplacedPoints.map((point) => renderPoint(point, false)) : <p className="text-xs text-slate-200">All points are placed.</p>}</div>
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
        {paths.every((path) => path.levelId !== levelId) ? <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-500">Create a path, then add points and place them on the canvas.</p> : null}
      </div>

      {placementTarget ? (
        <div className="sticky bottom-3 mx-3 flex items-center justify-between gap-3 rounded-md bg-slate-900/90 px-3 py-2 text-sm text-white shadow-lg">
          <span>Click the canvas to place the guided point.</span>
          <Button type="button" size="sm" variant="outline" onClick={onCancelPlacement}><X /> Cancel</Button>
        </div>
      ) : null}

      {editingPoint && draft ? (
        <div role="dialog" aria-modal="true" aria-labelledby="guided-point-editor-title" className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !uploading) setEditingPoint(null); }}>
          <form onSubmit={(event) => void savePoint(event)} className="w-full max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 id="guided-point-editor-title" className="text-xl font-semibold text-sky-500">Edit a Guided Point</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Close editor" disabled={uploading} onClick={() => setEditingPoint(null)}><X /></Button>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              Guided point title <span className="text-red-600">*</span>
              <Input required maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              Description
              <textarea className="min-h-28 w-full rounded-md border border-slate-300 p-3 text-sm font-normal" maxLength={2000} placeholder="Write a short description" value={draft.description ?? ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm font-medium">Point order<Input type="number" min={1} max={100} value={draft.order} onChange={(event) => setDraft({ ...draft, order: Math.max(1, Number(event.target.value) || 1) })} /></label>
              <label className="space-y-1 text-sm font-medium">Visit duration (seconds)<Input type="number" min={1} max={3600} value={draft.visitDurationSeconds} onChange={(event) => setDraft({ ...draft, visitDurationSeconds: Math.min(3600, Math.max(1, Number(event.target.value) || 1)) })} /></label>
            </div>
            <div className="space-y-2 text-sm font-medium">
              <span>Audio narration</span>
              <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-slate-400 p-4 text-sm font-normal text-slate-600">
                <Upload className="size-5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{audioFile?.name ?? (draft.audioUrl ? "Replace attached audio" : "Choose MP3, WAV, or OGG (max 16 MB)")}</span>
                <input className="sr-only" type="file" accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" onChange={(event) => { const file = event.target.files?.[0] ?? null; setAudioFile(file); }} />
              </label>
              {draft.audioUrl ? <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft({ ...draft, audioUrl: undefined }); setAudioFile(null); }}>Remove attached audio</Button> : null}
            </div>
            {editError ? <p role="alert" className="text-sm text-red-600">{editError}</p> : null}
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
