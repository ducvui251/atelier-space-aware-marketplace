"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { ExhibitionSceneDocument, Artwork, ExhibitionViewerSpawn, ExhibitionSceneDoor, ExhibitionSceneGuidedPath, ExhibitionSceneImagePlacement, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
import { useProgress } from "@react-three/drei";
import { ExhibitionLoading, SceneReady, ExhibitionLoadBoundary } from "./exhibition/ExhibitionLoading";
import { SpatialCanvas } from "./SpatialCanvas";
import { entryActions } from "@/lib/entry/entry-store";
import { ExhibitionLiveScene, type GuidedTourTarget, type PlacedArtwork } from "./exhibition/ExhibitionLiveScene";
import { ArtworkSpotlight } from "./exhibition/ArtworkSpotlight";
import { ViewerHud } from "./exhibition/ViewerHud";
import { WorksPanel } from "./exhibition/WorksPanel";
import { countFatalLoadErrors, viewSpot, type WalkRequest } from "./exhibition/viewer-input";
import { Button } from "@/components/ui/button";

const HINT_VISIBLE_MS = 5000;

interface ExhibitionViewerProps {
  publicExhibition?: boolean;
  scene?: ExhibitionSceneDocument;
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

export function ExhibitionViewer({ publicExhibition, scene, viewerSpawn, title, roomTemplateId, roomWidth, roomDepth, levelElevation, levelId, wallColor, wallSegments, doors, windows, stairs, style, imagePlacements, guidedPaths = [], placedArtworks, onExit }: ExhibitionViewerProps) {
  const errorBaseline = useRef(countFatalLoadErrors(useProgress.getState().errors));
  const [loadFailed, setLoadFailed] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [exploreReady, setExploreReady] = useState(false);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  // The walk-in picture (if the visitor came through one) waits for these: how far the room's files have come, then "standing".
  const loadProgress = useProgress((state) => state.progress);
  useEffect(() => entryActions.progress(loadProgress), [loadProgress]);
  useEffect(() => { if (sceneReady) entryActions.ready(); }, [sceneReady]);
  useEffect(() => { if (loadFailed) entryActions.end(); }, [loadFailed]); // the failure card (Try again) must be seen
  useEffect(() => {
    if (!sceneReady) return;
    const timer = window.setTimeout(() => setExploreReady(true), 550);
    return () => window.clearTimeout(timer);
  }, [sceneReady]);
  const [locked, setLocked] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [lightsOn, setLightsOn] = useState(false);
  const [lightIntensity, setLightIntensity] = useState(100);
  const [worksOpen, setWorksOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const walkApi = useRef<((request: WalkRequest) => void) | null>(null);
  useEffect(() => setCoarsePointer(window.matchMedia("(pointer: coarse)").matches), []);
  useEffect(() => {
    if (!exploreReady) return undefined;
    setHintVisible(true);
    const timer = window.setTimeout(() => setHintVisible(false), HINT_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [exploreReady]);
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

  function goToWork({ placement, artwork }: PlacedArtwork) {
    const spot = viewSpot({ x: placement.positionX, z: placement.positionZ, rotationYDeg: placement.rotationY });
    setWorksOpen(false);
    setTourPlaying(false);
    setSelectedArtwork(null);
    walkApi.current?.({ x: spot.x, z: spot.z, yaw: spot.yaw, onArrive: () => setSelectedArtwork(artwork) });
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <div role="application" aria-label={`${title}. A 3D gallery. Use the Works button for a list of artworks.`} className="absolute inset-0">
      <ExhibitionLoadBoundary onError={() => setLoadFailed(true)}>
      <SpatialCanvas cameraPosition={[viewerSpawn?.position[0] ?? 0, (levelElevation ?? 0) + (viewerSpawn?.cameraHeight ?? 1.6), viewerSpawn?.position[1] ?? 2.5]}>
        <Suspense fallback={null}>
        <ExhibitionLiveScene
          publicExhibition={publicExhibition}
          scene={scene}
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
          immersive={immersive}
          lightsOn={lightsOn}
          lightIntensityScale={lightIntensity / 100}
          walkApi={walkApi}
          selectedArtworkId={selectedArtwork?.id ?? null}
          onLockChange={(isLocked) => { setLocked(isLocked); if (!isLocked) setImmersive(false); }}
          onArtworkSelect={exploreReady ? setSelectedArtwork : undefined}
          guidedTourTarget={guidedTourTarget}
          paused={!exploreReady || selectedArtwork !== null || tourPlaying}
        />
        <SceneReady onReady={handleSceneReady} errorBaseline={errorBaseline.current} />
        </Suspense>
      </SpatialCanvas>
      </ExhibitionLoadBoundary>
      </div>
      {!exploreReady ? <ExhibitionLoading title={title} complete={sceneReady} onExit={onExit} errorBaseline={errorBaseline.current} failed={loadFailed} /> : null}

      <ViewerHud
        title={title}
        count={placedArtworks.length}
        onExit={onExit}
        immersive={immersive}
        onToggleImmersive={() => setImmersive((on) => !on)}
        hintVisible={hintVisible && exploreReady}
        onToggleHint={() => setHintVisible((on) => !on)}
        coarsePointer={coarsePointer}
        lightsOn={lightsOn}
        onToggleLights={() => {
          if (!lightsOn && lightIntensity === 0) setLightIntensity(100);
          setLightsOn((on) => !on);
        }}
        lightIntensity={lightIntensity}
        onLightIntensityChange={(intensity) => {
          setLightIntensity(intensity);
          setLightsOn(intensity > 0);
        }}
        onOpenWorks={() => setWorksOpen(true)}
      />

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

      <WorksPanel open={worksOpen} works={placedArtworks} onClose={() => setWorksOpen(false)} onGo={goToWork} />
      <ArtworkSpotlight artwork={selectedArtwork} onClose={() => setSelectedArtwork(null)} />
    </div>
  );
}
