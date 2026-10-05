"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import type { Artwork, ExhibitionViewerSpawn, ExhibitionSceneDoor, ExhibitionSceneGuidedPath, ExhibitionSceneImagePlacement, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
import { useProgress } from "@react-three/drei";
import { ExhibitionLoading, SceneReady, ExhibitionLoadBoundary } from "./exhibition/ExhibitionLoading";
import { SpatialCanvas } from "./SpatialCanvas";
import { ExhibitionLiveScene, type GuidedTourTarget, type PlacedArtwork } from "./exhibition/ExhibitionLiveScene";
import { ArtworkDetailSheet } from "./exhibition/ArtworkDetailSheet";
import { Button } from "@/components/ui/button";

interface ExhibitionViewerProps {
  viewerSpawn?: ExhibitionViewerSpawn;
  title: string;
  roomTemplateId?: string;
  roomWidth?: number;
  roomDepth?: number;
  levelElevation?: number;
  levelId?: string;
  wallColor?: string;
  wallSegments?: SceneWall[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  style?: ExhibitionSceneStyle;
  imagePlacements?: ExhibitionSceneImagePlacement[];
  guidedPaths?: ExhibitionSceneGuidedPath[];
  placedArtworks: PlacedArtwork[];
  onExit: () => void;
}

export function ExhibitionViewer({ viewerSpawn, title, roomTemplateId, roomWidth, roomDepth, levelElevation, levelId, wallColor, wallSegments, doors, windows, stairs, style, imagePlacements, guidedPaths = [], placedArtworks, onExit }: ExhibitionViewerProps) {
  const errorBaseline = useRef(useProgress.getState().errors.length);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [exploreReady, setExploreReady] = useState(false);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  useEffect(() => {
    if (!sceneReady) return;
    const timer = window.setTimeout(() => setExploreReady(true), 550);
    return () => window.clearTimeout(timer);
  }, [sceneReady]);
  const [locked, setLocked] = useState(false);
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork | null>(null);
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourPointIndex, setTourPointIndex] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const visiblePaths = useMemo(() => guidedPaths.filter((path) => path.visible && path.points.some((point) => point.position !== null)), [guidedPaths]);
  const selectedPath = visiblePaths.find((path) => path.id === selectedPathId) ?? visiblePaths[0] ?? null;
  const tourPoints = useMemo(
    () => [...(selectedPath?.points ?? [])].filter((point) => point.position !== null).sort((a, b) => a.order - b.order),
    [selectedPath],
  );
  const currentTourPoint = tourPlaying ? tourPoints[tourPointIndex] ?? null : null;
  const nextTourPoint = tourPoints[tourPointIndex + 1];
  const guidedTourTarget: GuidedTourTarget | null = currentTourPoint?.position
    ? { point: currentTourPoint as GuidedTourTarget["point"], nextPosition: nextTourPoint?.position ?? undefined }
    : null;

  const stepTourPoint = useCallback((direction: -1 | 1) => {
    setTourPointIndex((index) => Math.max(0, Math.min(tourPoints.length - 1, index + direction)));
  }, [tourPoints.length]);

  useEffect(() => {
    if (!tourPlaying || !tourPoints.length) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, audio, [contenteditable='true']")) return;
      if (event.key === "ArrowLeft") stepTourPoint(-1);
      else if (event.key === "ArrowRight") stepTourPoint(1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [stepTourPoint, tourPlaying, tourPoints.length]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!tourPlaying || !currentTourPoint?.audioUrl || !audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => undefined);
  }, [currentTourPoint?.audioUrl, currentTourPoint?.id, tourPlaying]);

  function startOrPauseTour() {
    if (!selectedPath || !tourPoints.length) return;
    setSelectedArtwork(null);
    setTourPlaying((playing) => !playing);
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <ExhibitionLoadBoundary onError={() => setLoadFailed(true)}>
      <SpatialCanvas cameraPosition={[viewerSpawn?.position[0] ?? 0, (levelElevation ?? 0) + (viewerSpawn?.cameraHeight ?? 1.6), viewerSpawn?.position[1] ?? 2.5]}>
        <Suspense fallback={null}>
        <ExhibitionLiveScene
          ready={exploreReady}
          viewerSpawn={viewerSpawn}
          roomTemplateId={roomTemplateId}
          roomWidth={roomWidth}
          roomDepth={roomDepth}
          levelElevation={levelElevation}
          levelId={levelId}
          wallColor={wallColor}
          wallSegments={wallSegments}
          doors={doors}
          windows={windows}
          stairs={stairs}
          style={style}
          imagePlacements={imagePlacements}
          placedArtworks={placedArtworks}
          onLockChange={setLocked}
          onArtworkSelect={exploreReady ? setSelectedArtwork : undefined}
          guidedTourTarget={guidedTourTarget}
          paused={!exploreReady || selectedArtwork !== null || tourPlaying}
        />
        <SceneReady onReady={handleSceneReady} errorBaseline={errorBaseline.current} />
        </Suspense>
      </SpatialCanvas>
      </ExhibitionLoadBoundary>
      {!exploreReady ? <ExhibitionLoading title={title} complete={sceneReady} onExit={onExit} errorBaseline={errorBaseline.current} failed={loadFailed} /> : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-md border border-border bg-surface/95 px-4 py-2 shadow-sm">
          <p className="text-body-sm font-medium text-foreground">{title}</p>
          <span className="text-caption text-muted-foreground">
            {placedArtworks.length} {placedArtworks.length === 1 ? "artwork" : "artworks"}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={onExit} className="pointer-events-auto">
          <X /> Exit
        </Button>
      </div>

      {exploreReady && visiblePaths.length ? (
        <div className="absolute right-4 top-16 z-10 w-72 rounded-md border border-border bg-surface/95 p-3 shadow-lg">
          <label className="block text-xs font-medium text-muted-foreground" htmlFor="guided-tour-path">Guided path</label>
          <div className="mt-2 flex gap-2">
            <select
              id="guided-tour-path"
              value={selectedPath?.id ?? ""}
              className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
              onChange={(event) => { setSelectedPathId(event.target.value); setTourPointIndex(0); setTourPlaying(false); }}
            >
              {visiblePaths.map((path) => <option key={path.id} value={path.id}>{path.title}</option>)}
            </select>
            <Button size="sm" onClick={startOrPauseTour} disabled={!tourPoints.length}>
              {tourPlaying ? <><Pause /> Pause</> : <><Play /> {tourPointIndex > 0 && tourPointIndex < tourPoints.length ? "Resume" : "Start"}</>}
            </Button>
          </div>
          {tourPlaying && currentTourPoint ? (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-sm font-medium text-foreground">{currentTourPoint.title}</p>
              {currentTourPoint.description ? <p className="mt-1 text-xs text-muted-foreground">{currentTourPoint.description}</p> : null}
              <div className="mt-2 flex items-center justify-between gap-2">
                <Button size="icon" variant="outline" aria-label="Previous point" disabled={tourPointIndex === 0} onClick={() => stepTourPoint(-1)}><ChevronLeft /></Button>
                <p className="text-xs text-muted-foreground">Point {tourPointIndex + 1} of {tourPoints.length}</p>
                <Button size="icon" variant="outline" aria-label="Next point" disabled={tourPointIndex >= tourPoints.length - 1} onClick={() => stepTourPoint(1)}><ChevronRight /></Button>
              </div>
              <p className="mt-1 text-center text-xs text-muted-foreground">Use ← / → to move between points</p>
              {currentTourPoint.audioUrl ? <audio ref={audioRef} key={currentTourPoint.id} className="mt-2 w-full" controls autoPlay src={currentTourPoint.audioUrl} /> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {locked && !selectedArtwork && !tourPlaying ? (
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-white/40"
        />
      ) : null}

      {exploreReady && !locked && !tourPlaying ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/40">
          <div className="rounded-md border border-border bg-surface px-4 py-3 text-center shadow-sm">
            <p className="text-body-sm font-medium text-foreground">Click to look around</p>
          <p className="mt-1 text-caption text-muted-foreground">WASD to move · Click doors to open/close · Esc to exit</p>
          </div>
        </div>
      ) : null}

      <ArtworkDetailSheet artwork={selectedArtwork} onClose={() => setSelectedArtwork(null)} />
    </div>
  );
}
