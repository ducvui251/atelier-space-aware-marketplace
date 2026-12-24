"use client";

import { FitzPaintingModeContext } from "../spatial/fitz-painting-mode";
import { GroupExhibitionSettings } from "../exhibitions/GroupExhibitionSettings";
import { PrivateGroupSettings } from "../exhibitions/PrivateGroupSettings";
import { publishOptions, exhibitionStatusLabel } from "@/lib/private-group-ui";
import { useLiveExhibition } from "../exhibitions/use-live-exhibition";
import { groupSlotWallId, GALLERY_ARTWORK_SLOTS, isGroupExhibition } from "@atelier/contracts";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as PublishMenu from "@radix-ui/react-dropdown-menu";
import type { ThreeEvent } from "@react-three/fiber";
import { ArrowLeft, Box, Brush, CirclePlus, ExternalLink, Eye, Grid2X2, Plus, Redo2, Rocket, Route, Save, Trash2, Undo2, X } from "lucide-react";
import { getViewerSpawnError, DEFAULT_GUIDED_CAMERA_HEIGHT, EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, IMAGE_UPLOAD_ALLOWED_MIME_TYPES, IMAGE_UPLOAD_MAX_BYTES, MAX_EXHIBITION_DECORATIONS, type Artwork, type Exhibition, type ExhibitionDecorationKind, type ExhibitionDoorType, type ExhibitionPlacement, type ExhibitionRoomTemplateId, type ExhibitionSceneDecoration, type ExhibitionSceneDocument, type ExhibitionSceneDoor, type ExhibitionSceneGuidedPath, type ExhibitionSceneGuidedPoint, type ExhibitionSceneImagePlacement, type ExhibitionSceneLight, type ExhibitionSceneLevel, type ExhibitionSceneStair, type ExhibitionSceneStairType, type ExhibitionSceneStyle, type ExhibitionSceneWall, type ExhibitionSceneWindow, type ExhibitionSceneWindowType, type ExhibitionSurfaceMaterial, type ExhibitionViewerSpawn, type SceneWall } from "@atelier/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiFetch, ApiError } from "@/lib/client/api";
import { useApiResource, useAuth } from "@/lib/client/hooks";
import { exhibitionArtworksUrl } from "@/lib/exhibition-artworks";
import { exhibitionsHomePath } from "@/lib/exhibitions-home";
import { ArtworkMesh } from "@/components/spatial/ArtworkMesh";
import {
  createSceneFromExhibition,
  initialEditorCameraPose,
  createDefaultScene,
  createInitialEditorState,
  clampPointToWorkspace,
  editorReducer,
  levelHasContent,
  snapPoint,
  type EditorCameraPose,
  type EditorTool,
  type WallEndpoint,
} from "./editor-state";
import { deriveRoofLoops } from "@/components/spatial/roof-geometry";
import type { DerivedRoofLoop } from "@/components/spatial/roof-geometry";
import { ExhibitionEditorViewport } from "./ExhibitionEditorViewport";
import { ExhibitionEditorStepLayout, SharedEditorLayout } from "./ExhibitionEditorStepLayout";
import { LevelControls } from "./LevelControls";
import { AddContentStep, frameColorFor } from "./AddContentStep";
import { CreatePathsStep } from "./CreatePathsStep";
import { resolveSceneStyle } from "@/components/spatial/scene-style";
import { EXHIBITION_ROOM_OPTIONS, getExhibitionRoomName, getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";
import { wallLength } from "@/components/spatial/door-geometry";
import { SURFACE_WALLPAPERS, surfaceWallpaperTextureSource } from "@/components/spatial/surface-textures";
import { usePortalContainer } from "@/components/ui/portal-container";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import { createPortal } from "react-dom";
import { lightAtWallPoint } from "./light-placement";
import { ColorField } from "./ColorField";
import { DecorationsPanel } from "./DecorationsPanel";
import { decorationAt } from "./decoration-placement";

interface ExhibitionEditorProps {
  id: string;
}

const WORKFLOW_STEPS = ["Define Space", "Shape Style", "Add Content", "Create Paths", "Publish & Share"];
const WORKFLOW_ICONS = [Box, Brush, CirclePlus, Route, Rocket];
const PREMADE_STRUCTURE_MODELS = EXHIBITION_ROOM_OPTIONS.filter((option) => option.modelFile).sort((a, b) => a.name.localeCompare(b.name));
type PremadeStructureModel = (typeof PREMADE_STRUCTURE_MODELS)[number];
type PlacementOnlyWall = ExhibitionSceneWall & {
  placementOnly: true;
  inwardNormal?: [number, number];
};

function createPremadePlacementWalls(model: PremadeStructureModel, levelId: string): PlacementOnlyWall[] {
  const slots = GALLERY_ARTWORK_SLOTS[model.id];
  if (slots) return slots.map((slot, index) => {
    const [x, , z] = slot.center;
    const dx = slot.normal[1] * slot.width / 2;
    const dz = -slot.normal[0] * slot.width / 2;
    return { id: `premade-${model.id}-${index}`, levelId, start: [x - dx, z - dz] as [number, number], end: [x + dx, z + dz] as [number, number], height: slot.center[1] + slot.height / 2, thickness: 0.01, placementOnly: true, inwardNormal: [...slot.normal] as [number, number] };
  });
  const height = model.placementWallHeightMeters ?? model.dimensionsMeters?.[1] ?? 3.2;
  if (model.placementSurfaces) {
    return model.placementSurfaces.map((surface, index) => {
      const [centerX, centerZ] = surface.center;
      const halfWidth = surface.width / 2;
      const angle = surface.angleRadians ?? (surface.axis === "x" ? 0 : Math.PI / 2);
      const dx = halfWidth * Math.cos(angle);
      const dz = halfWidth * Math.sin(angle);
      const start: [number, number] = [centerX - dx, centerZ - dz];
      const end: [number, number] = [centerX + dx, centerZ + dz];
      return {
        id: `premade-${model.id}-${index}`,
        levelId,
        start,
        end,
        height,
        thickness: 0.1,
        placementOnly: true,
        inwardNormal: [...surface.normal] as [number, number],
      };
    });
  }

  if (model.placementRadiusMeters) {
    const [radiusX, radiusZ] = model.placementRadiusMeters;
    const segmentCount = 40;
    const segmentAngle = (Math.PI * 2) / segmentCount;
    return Array.from({ length: segmentCount }, (_, index) => index)
      .filter((index) => index % 4 !== 0)
      .map((index) => {
        const centerAngle = index * segmentAngle;
        const startAngle = centerAngle - segmentAngle / 2;
        const endAngle = centerAngle + segmentAngle / 2;
        const inward: [number, number] = [-Math.cos(centerAngle) / radiusX, -Math.sin(centerAngle) / radiusZ];
        const normalLength = Math.hypot(...inward);
        const normal: [number, number] = [inward[0] / normalLength, inward[1] / normalLength];
        const start: [number, number] = [radiusX * Math.cos(startAngle), radiusZ * Math.sin(startAngle)];
        const end: [number, number] = [radiusX * Math.cos(endAngle), radiusZ * Math.sin(endAngle)];
        return {
          id: `premade-${model.id}-${index}`,
          levelId,
          start,
          end,
          height,
          thickness: 0.1,
          placementOnly: true,
          inwardNormal: normal,
        };
      });
  }

  const [width, , depth] = model.dimensionsMeters ?? [10, 3.2, 10];
  const x = width / 2;
  const z = depth / 2;
  return [
    { id: `premade-${model.id}-front`, levelId, start: [-x, -z], end: [x, -z], height, thickness: 0.1, placementOnly: true },
    { id: `premade-${model.id}-right`, levelId, start: [x, -z], end: [x, z], height, thickness: 0.1, placementOnly: true },
    { id: `premade-${model.id}-back`, levelId, start: [x, z], end: [-x, z], height, thickness: 0.1, placementOnly: true },
    { id: `premade-${model.id}-left`, levelId, start: [-x, z], end: [-x, -z], height, thickness: 0.1, placementOnly: true },
  ];
}
const WINDOW_OPTIONS = [
  { type: "center", name: "Center" },
  { type: "top", name: "Top" },
  { type: "panoramic", name: "Panoramic" },
] as const satisfies readonly { type: ExhibitionSceneWindowType; name: string }[];
const STAIR_OPTIONS = [
  { type: "straight", name: "Straight", path: "M22 45h13v-7h13v-7h13v-7h13v-7h13" },
  { type: "l-left", name: "L left", path: "M30 60V25h27v-8h27" },
  { type: "l-right", name: "L right", path: "M70 60V25H43v-8H16" },
  { type: "u-left", name: "U left", path: "M25 60V23h46v37" },
  { type: "u-right", name: "U right", path: "M75 60V23H29v37" },
] as const satisfies readonly { type: ExhibitionSceneStairType; name: string; path: string }[];

function WorkflowNavigation({ activeStep, busy, onSelect }: { activeStep: number; busy: boolean; onSelect: (step: number) => void }) {
  return (
    <nav aria-label="Exhibition workflow" className="grid grid-cols-5 gap-1 border-b border-border p-2">
      {WORKFLOW_STEPS.map((label, index) => {
        const Icon = WORKFLOW_ICONS[index];
        return (
        <button
          key={label}
          type="button"
          onClick={() => onSelect(index)}
          disabled={busy}
          aria-current={index === activeStep ? "step" : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-center text-[10px] leading-tight transition-colors ${index === activeStep ? "bg-[#36a2f6] font-semibold text-white shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
        >
          <Icon className="size-5" strokeWidth={1.8} />
          <span>{label}</span>
        </button>
        );
      })}
    </nav>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The exhibition editor is unavailable.";
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="grid gap-1 text-caption text-muted-foreground">
      <span>{label}</span>
      <Input
        type="number"
        step="0.1"
        value={value}
        aria-label={label}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
      />
    </label>
  );
}

function IntensityField({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <label className="grid gap-1 text-caption text-muted-foreground">
      <span className="flex justify-between gap-2"><span>{label}</span><output>{value.toFixed(1)}</output></span>
      <input type="range" min="0" max={max} step="0.1" value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

export function ExhibitionEditor({ id }: ExhibitionEditorProps) {
  const portalContainer = usePortalContainer(); // dialogs and menus open inside the workspace theme
  const router = useRouter();
  const { currentUser } = useAuth();
  const [state, dispatch] = useReducer(editorReducer, undefined, () => createInitialEditorState());
  const [savedScene, setSavedScene] = useState(state.scene);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const failedAutoSaveScene = useRef<ExhibitionSceneDocument | null>(null);
  const [exhibitionTitle, setExhibitionTitle] = useState("Exhibition");
  const [exhibition, setExhibition] = useState<Exhibition | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [objectToSelect, setObjectToSelect] = useState<{ id: string; kind: "catalog" | "upload" | "light" | "decoration" } | null>(null);
  const workflowStorageKey = `exhibition-editor-step:${id}`;
  const [selectedStructure, setSelectedStructure] = useState<{ kind: "door" | "window" | "stair"; id: string } | null>(null);
  const [wallTransformMode, setWallTransformMode] = useState<"translate" | "rotate" | undefined>();
  const [defineSpaceMode, setDefineSpaceMode] = useState<"premade" | "custom">("custom");
  const [selectedPremadeModel, setSelectedPremadeModel] = useState<PremadeStructureModel | null>(null);
  const [confirmingRoomReplacement, setConfirmingRoomReplacement] = useState(false);
  const [confirmingCustomReplacement, setConfirmingCustomReplacement] = useState(false);
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [customComponent, setCustomComponent] = useState<"walls" | "doors" | "windows" | "stairs">("walls");
  const [doorType, setDoorType] = useState<ExhibitionDoorType>("single");
  const [windowType, setWindowType] = useState<ExhibitionSceneWindowType>("center");
  const [stairType, setStairType] = useState<ExhibitionSceneStairType>("straight");
  const [previewMode, setPreviewMode] = useState(false);
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [selectedGuidedPointId, setSelectedGuidedPointId] = useState<string | null>(null);
  const [pathsTab, setPathsTab] = useState<"spawn" | "paths">("spawn");
  const [spawnSelected, setSpawnSelected] = useState(false);
  const [placingSpawn, setPlacingSpawn] = useState(false);
  const [placementTarget, setPlacementTarget] = useState<{ pathId: string; pointId: string } | null>(null);
  const [guidedCameraMode, setGuidedCameraMode] = useState<"translate" | "rotate">("translate");
  const [guidedHeightPreview, setGuidedHeightPreview] = useState<{ pointId: string; height: number } | null>(null);
  const cameraPoseRef = useRef<EditorCameraPose | null>(null);
  // Kept loaded on every step, so switching tabs never empties the room while the same data is fetched again.
  const sharedPlacementsResource = useApiResource<{ items: ExhibitionPlacement[]; total: number }>(`/api/exhibitions/${encodeURIComponent(id)}/placements`);
  const sharedArtworksResource = useApiResource<{ items: Artwork[]; total: number }>(exhibitionArtworksUrl(exhibition?.contentKind));
  const { snapshot: liveSnapshot } = useLiveExhibition(id, isGroupExhibition(exhibition?.type), {
    status: exhibition?.status ?? "draft", placements: sharedPlacementsResource.data?.items ?? [], placedArtworks: [],
  });
  useEffect(() => {
    if (!isGroupExhibition(exhibition?.type)) return;
    sharedPlacementsResource.refresh();
    sharedArtworksResource.refresh();
    // Refresh the viewport resources only when the live server revision changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSnapshot]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void apiFetch<Exhibition>(`/api/exhibitions/${encodeURIComponent(id)}`)
      .then((loaded) => {
        if (cancelled) return;
        const scene = loaded.scene ?? createSceneFromExhibition(loaded);
        cameraPoseRef.current = initialEditorCameraPose(scene, loaded.roomTemplateId);
        dispatch({ type: "load", scene });
        setSelectedPathId(scene.guidedPaths?.find((path) => path.levelId === scene.activeLevelId)?.id ?? null);
        setPlacementTarget(null);
        setSavedScene(scene);
        setExhibitionTitle(loaded.title);
        setExhibition(loaded);
        let restoredStep = 0;
        try {
          const step = Number(window.sessionStorage.getItem(workflowStorageKey));
          if (Number.isInteger(step) && step >= 0 && step < WORKFLOW_STEPS.length) restoredStep = step;
        } catch {
          // The editor still opens when browser storage is disabled.
        }
        if (isGroupExhibition(loaded.type) && loaded.firstPublishedAt && restoredStep !== 2) restoredStep = 4;
        setObjectToSelect(null);
        setActiveStep(restoredStep);
        setDefineSpaceMode(getExhibitionRoomOption(loaded.roomTemplateId)?.modelFile ? "premade" : "custom");
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setLoadError(errorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadToken, workflowStorageKey]);

  const deleteSelection = useCallback(() => {
    if (selectedStructure?.kind === "door") dispatch({ type: "delete-door", doorId: selectedStructure.id });
    else if (selectedStructure?.kind === "window") dispatch({ type: "delete-window", windowId: selectedStructure.id });
    else if (selectedStructure?.kind === "stair") dispatch({ type: "delete-stair", stairId: selectedStructure.id });
    else dispatch({ type: "delete-selected" });
    setSelectedStructure(null);
  }, [selectedStructure]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (previewMode) return;
      if (event.key === "Escape") dispatch({ type: "cancel-wall" });
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? "redo" : "undo" });
      }
      const target = event.target;
      const editingText = target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      const key = event.key.toLowerCase();
      if (activeStep === 0 && (state.selectedWallId || selectedStructure) && !previewMode && !editingText && !event.ctrlKey && !event.metaKey && !event.altKey && (key === "w" || key === "e")) {
        event.preventDefault();
        dispatch({ type: "set-tool", tool: "select" });
        setWallTransformMode(key === "w" ? "translate" : "rotate");
      }
      if (activeStep === 0 && event.key.toLowerCase() === "v" && !editingText) {
        event.preventDefault();
        dispatch({ type: "set-tool", tool: "select" });
      }
      if (activeStep === 0 && event.key.toLowerCase() === "c" && !editingText) {
        event.preventDefault();
        setCustomComponent("walls");
        dispatch({ type: "set-tool", tool: "wall" });
      }
      if (activeStep === 0 && event.key === "Delete" && !editingText) {
        event.preventDefault();
        deleteSelection();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeStep, state.selectedWallId, selectedStructure, previewMode, deleteSelection]);

  const activeLevel = state.scene.levels.find((level) => level.id === state.scene.activeLevelId) ?? state.scene.levels[0];
  const activeWalls = useMemo(
    () => state.scene.walls.filter((wall) => wall.levelId === activeLevel?.id),
    [activeLevel?.id, state.scene.walls],
  );
  // Looked up by id, not in the picker list, so a room that is no longer offered keeps its artwork walls.
  const currentRoom = getExhibitionRoomOption(exhibition?.roomTemplateId);
  const premadeModel = currentRoom?.modelFile ? currentRoom : undefined;
  const placementOnlyWalls = useMemo(
    () => premadeModel && activeLevel ? createPremadePlacementWalls(premadeModel, activeLevel.id) : [],
    [activeLevel, premadeModel],
  );
  const contentWalls = useMemo(() => premadeModel && GALLERY_ARTWORK_SLOTS[premadeModel.id] ? placementOnlyWalls : [...activeWalls, ...placementOnlyWalls], [activeWalls, placementOnlyWalls, premadeModel]);
  const activeDoors = useMemo(
    () => (state.scene.doors ?? []).filter((door) => door.levelId === activeLevel?.id),
    [activeLevel?.id, state.scene.doors],
  );
  const roofLoops = useMemo(
    () => activeLevel ? deriveRoofLoops(state.scene).filter((loop) => loop.levelId === activeLevel.id) : [],
    [activeLevel, state.scene],
  );
  const allRoofLoops = useMemo(() => deriveRoofLoops(state.scene), [state.scene]);
  const sharedArtworksById = useMemo(() => {
    const artworks = new Map((sharedArtworksResource.data?.items ?? []).map((artwork) => [artwork.id, artwork]));
    liveSnapshot.placedArtworks.forEach(({ artwork }) => artworks.set(artwork.id, artwork));
    return artworks;
  }, [sharedArtworksResource.data, liveSnapshot.placedArtworks]);
  const sharedArtworkTitles = useMemo(() => new Map([...sharedArtworksById].map(([artworkId, artwork]) => [artworkId, artwork.title])), [sharedArtworksById]);
  const sharedArtworkCount = sharedPlacementsResource.data?.items.length ?? exhibition?.artworkCount ?? 0;
  const selectedWall = activeWalls.find((wall) => wall.id === state.selectedWallId) ?? null;
  const sceneStyle = useMemo(
    () => resolveSceneStyle(state.scene.style, exhibition?.roomTemplateId),
    [exhibition?.roomTemplateId, state.scene.style],
  );
  const activeWindows = useMemo(
    () => (state.scene.windows ?? []).filter((window) => window.levelId === activeLevel?.id),
    [activeLevel?.id, state.scene.windows],
  );
  const activeStairs = useMemo(
    () => (state.scene.stairs ?? []).filter((stair) => stair.levelId === activeLevel?.id),
    [activeLevel?.id, state.scene.stairs],
  );
  const selectedDoor = selectedStructure?.kind === "door" ? activeDoors.find((item) => item.id === selectedStructure.id) : undefined;
  const selectedWindow = selectedStructure?.kind === "window" ? activeWindows.find((item) => item.id === selectedStructure.id) : undefined;
  const selectedStair = selectedStructure?.kind === "stair" ? activeStairs.find((item) => item.id === selectedStructure.id) : undefined;

  useEffect(() => {
    if (selectedStructure && !selectedDoor && !selectedWindow && !selectedStair) setSelectedStructure(null);
  }, [selectedStructure, selectedDoor, selectedWindow, selectedStair]);


  function selectStructure(kind: "door" | "window" | "stair", id: string) {
    setSelectedStructure({ kind, id });
    setCustomComponent(kind === "door" ? "doors" : kind === "window" ? "windows" : "stairs");
    setWallTransformMode("translate");
    dispatch({ type: "set-tool", tool: "select" });
    dispatch({ type: "select-wall", wallId: null });
  }

  const levelGuidedPaths = (state.scene.guidedPaths ?? []).filter((path) => path.levelId === activeLevel?.id);
  const activeGuidedPath = levelGuidedPaths.find((path) => path.id === selectedPathId) ?? levelGuidedPaths[0] ?? null;
  const placedGuidedPoints = [...(activeGuidedPath?.points ?? [])].filter((point) => point.position).sort((a, b) => a.order - b.order);
  const selectedGuidedPoint = placedGuidedPoints.find((point) => point.id === selectedGuidedPointId) ?? null;
  const selectedGuidedPointIndex = selectedGuidedPoint ? placedGuidedPoints.findIndex((point) => point.id === selectedGuidedPoint.id) : -1;
  const nextGuidedPointPosition = placedGuidedPoints[selectedGuidedPointIndex + 1]?.position;
  const defaultCameraYaw = selectedGuidedPoint?.position
    ? Math.atan2(selectedGuidedPoint.position[0] - (nextGuidedPointPosition?.[0] ?? 0), selectedGuidedPoint.position[1] - (nextGuidedPointPosition?.[1] ?? 0))
    : 0;
  const viewerSpawn = state.scene.viewerSpawn;
  const spawnError = getViewerSpawnError({ ...state.scene, walls: [...state.scene.walls, ...(premadeModel && viewerSpawn ? createPremadePlacementWalls(premadeModel, viewerSpawn.levelId) : [])] });
  const selectedGuidedCamera = pathsTab === "spawn" && spawnSelected && viewerSpawn?.levelId === activeLevel?.id ? {
    id: "viewer-start", title: "Viewer Start", position: viewerSpawn.position,
    yaw: viewerSpawn.cameraYaw ?? 0, pitch: viewerSpawn.cameraPitch ?? 0, roll: viewerSpawn.cameraRoll ?? 0,
    height: viewerSpawn.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT,
  } : pathsTab === "paths" && selectedGuidedPoint?.position ? {
    id: selectedGuidedPoint.id,
    title: selectedGuidedPoint.title,
    position: selectedGuidedPoint.position,
    yaw: selectedGuidedPoint.cameraYaw ?? defaultCameraYaw,
    pitch: selectedGuidedPoint.cameraPitch ?? 0,
    roll: selectedGuidedPoint.cameraRoll ?? 0,
    height: selectedGuidedPoint.cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT,
  } : undefined;
  const dirty = JSON.stringify(state.scene) !== JSON.stringify(savedScene);

  function selectTool(tool: EditorTool) {
    setSelectedStructure(null);
    dispatch({ type: "select-wall", wallId: null });
    dispatch({ type: "set-tool", tool });
    if (tool === "wall" || tool === "door" || tool === "window" || tool === "stair") {
      setCustomComponent(tool === "wall" ? "walls" : tool === "door" ? "doors" : tool === "window" ? "windows" : "stairs");
    }
    setSavedMessage(null);
  }

  function removeActiveLevel() {
    if (!activeLevel || activeLevel.id === state.scene.levels[0]?.id) return;
    const hasContent = levelHasContent(state.scene, activeLevel.id);
    if (hasContent && !window.confirm(`Remove ${activeLevel.name} and its walls and content?`)) return;
    dispatch({ type: "remove-active-level" });
    setSavedMessage(null);
  }

  function updateSelectedWall(patch: Partial<ExhibitionSceneWall>) {
    if (!selectedWall) return;
    dispatch({ type: "update-wall", wallId: selectedWall.id, patch });
    setSavedMessage(null);
  }

  function paintWallWallpaper(wallId: string, wallpaper: string) {
    if (state.scene.walls.find((wall) => wall.id === wallId)?.wallpaper === wallpaper) return;
    dispatch({ type: "update-wall", wallId, patch: { wallpaper } });
    setSavedMessage(null);
  }

  function updateSceneStyle(patch: Partial<ExhibitionSceneStyle>) {
    dispatch({ type: "update-style", patch: { ...sceneStyle, ...patch } });
    setSavedMessage(null);
  }

  const saveScene = useCallback(async (sceneOverride = state.scene): Promise<boolean> => {
    if (isGroupExhibition(exhibition?.type) && exhibition.firstPublishedAt) return true;
    setBusy(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await apiFetch<Exhibition>(`/api/exhibitions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ scene: sceneOverride }),
      });
      setSavedScene(sceneOverride);
      setExhibition(updated);
      setSavedMessage("Space saved");
      failedAutoSaveScene.current = null;
      return true;
    } catch (saveError) {
      setError(errorMessage(saveError));
      failedAutoSaveScene.current = sceneOverride;
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, state.scene, exhibition]);

  useEffect(() => {
    if (loading || busy || state.dragStartScene || !dirty || failedAutoSaveScene.current === state.scene) return;
    const timer = window.setTimeout(() => void saveScene(state.scene), 700);
    return () => window.clearTimeout(timer);
  }, [busy, dirty, loading, saveScene, state.scene, state.dragStartScene]);

  function updateImagePlacements(imagePlacements: ExhibitionSceneImagePlacement[]) {
    dispatch({ type: "update-image-placements", imagePlacements });
    setSavedMessage(null);
  }

  function createGuidedPath(path: ExhibitionSceneGuidedPath) {
    dispatch({ type: "add-guided-path", path });
    setSavedMessage(null);
  }

  function updateGuidedPath(pathId: string, patch: Partial<Pick<ExhibitionSceneGuidedPath, "title" | "visible">>) {
    dispatch({ type: "update-guided-path", pathId, patch });
    setSavedMessage(null);
  }

  function deleteGuidedPath(pathId: string) {
    dispatch({ type: "delete-guided-path", pathId });
    if (selectedPathId === pathId) setSelectedPathId(null);
    if (placementTarget?.pathId === pathId) setPlacementTarget(null);
    setSavedMessage(null);
  }

  function createGuidedPoint(pathId: string, point: ExhibitionSceneGuidedPoint) {
    dispatch({ type: "add-guided-point", pathId, point });
    setSavedMessage(null);
  }

  function updateGuidedPoint(pathId: string, pointId: string, patch: Partial<ExhibitionSceneGuidedPoint>) {
    dispatch({ type: "update-guided-point", pathId, pointId, patch });
    setSavedMessage(null);
  }

  function updateViewerSpawn(spawn: ExhibitionViewerSpawn | undefined) {
    dispatch({ type: "set-viewer-spawn", spawn });
    if (!spawn) { setSpawnSelected(false); setPlacingSpawn(false); }
    setSavedMessage(null);
  }

  function selectViewerSpawn(mode: "translate" | "rotate") {
    if (!viewerSpawn) return;
    dispatch({ type: "set-active-level", levelId: viewerSpawn.levelId });
    setPlacementTarget(null);
    setPlacingSpawn(false);
    setSelectedGuidedPointId(null);
    setSpawnSelected(true);
    setGuidedCameraMode(mode);
  }

  function selectGuidedPoint(pathId: string, pointId: string) {
    if (pointId === "viewer-start") { selectViewerSpawn("translate"); return; }
    setSpawnSelected(false);
    setPlacementTarget(null);
    setGuidedCameraMode("translate");
    setSelectedPathId(pathId);
    setSelectedGuidedPointId(pointId);
  }

  function commitGuidedCameraRotation(pointId: string, yaw: number, pitch: number, roll: number) {
    if (pointId === "viewer-start" && viewerSpawn) { updateViewerSpawn({ ...viewerSpawn, cameraYaw: yaw, cameraPitch: pitch, cameraRoll: roll }); return; }
    const path = (state.scene.guidedPaths ?? []).find((candidate) => candidate.points.some((point) => point.id === pointId));
    if (path) updateGuidedPoint(path.id, pointId, { cameraYaw: yaw, cameraPitch: pitch, cameraRoll: roll });
  }

  function commitGuidedCameraMove(pointId: string, position: [number, number], cameraHeight: number) {
    if (pointId === "viewer-start" && viewerSpawn) { updateViewerSpawn({ ...viewerSpawn, position, cameraHeight }); return; }
    const path = (state.scene.guidedPaths ?? []).find((candidate) => candidate.points.some((point) => point.id === pointId));
    if (path) updateGuidedPoint(path.id, pointId, { position, cameraHeight });
  }

  function deleteGuidedPoint(pathId: string, pointId: string) {
    dispatch({ type: "delete-guided-point", pathId, pointId });
    if (placementTarget?.pathId === pathId && placementTarget.pointId === pointId) setPlacementTarget(null);
    setSavedMessage(null);
  }

  async function selectWorkflowStep(step: number, object: typeof objectToSelect = null) {
    if (step === activeStep || busy) return;
    if (isGroupExhibition(exhibition?.type) && exhibition.firstPublishedAt && step !== 2 && step !== 4) { setError("Group exhibition layout is locked after opening for artists. You can manage contributions and publishing."); return; }
    if (dirty && !(await saveScene())) return;
    // Add Content changes placements on the server; pick them up while the old ones stay on screen.
    if (activeStep === 2) { sharedPlacementsResource.refresh(); sharedArtworksResource.refresh(); }
    setSelectedStructure(null);
    setSpawnSelected(false);
    setPlacingSpawn(false);
    setObjectToSelect(object);
    setActiveStep(step);
    try {
      window.sessionStorage.setItem(workflowStorageKey, String(step));
    } catch {
      // The workflow is usable without browser storage.
    }
  }

  async function leaveEditor() {
    if (busy || (dirty && !(await saveScene()))) return;
    router.push(exhibitionsHomePath(currentUser?.role)); // an admin goes back to the admin dashboard
  }

  function handleGroundPointerDown(point: [number, number]) {
    if (activeStep === 3 && placingSpawn && activeLevel) {
      const spawn: ExhibitionViewerSpawn = { levelId: activeLevel.id, position: clampPointToWorkspace(snapPoint(point)), cameraHeight: DEFAULT_GUIDED_CAMERA_HEIGHT, cameraYaw: 0, cameraPitch: 0, cameraRoll: 0 };
      const error = getViewerSpawnError({ ...state.scene, walls: [...state.scene.walls, ...placementOnlyWalls] }, spawn);
      if (error) { setError(error); return false; }
      updateViewerSpawn(spawn);
      setPlacingSpawn(false);
      setSpawnSelected(true);
      setGuidedCameraMode("translate");
      setError(null);
      return false;
    }
    if (activeStep === 3 && placementTarget) {
      dispatch({ type: "place-guided-point", ...placementTarget, position: clampPointToWorkspace(snapPoint(point)) });
      setSelectedGuidedPointId(placementTarget.pointId);
      setPlacementTarget(null);
      setSavedMessage(null);
      return false;
    }
    if (state.tool === "stair") {
      dispatch({ type: "place-stair", point: clampPointToWorkspace(snapPoint(point)), stairType });
      setSavedMessage(null);
      return false;
    }
    if (state.tool === "wall") {
      dispatch({ type: "begin-wall-draw", point: clampPointToWorkspace(point) });
      setSavedMessage(null);
      return true;
    } else {
      setSelectedStructure(null);
      dispatch({ type: "select-wall", wallId: null });
    }
    setSavedMessage(null);
    return false;
  }

  async function replaceRoom(roomTemplateId: ExhibitionRoomTemplateId, replacementScene: ExhibitionSceneDocument, nextMode: "premade" | "custom") {
    if (!exhibition || busy || !confirmReplaceChecked) return;
    setBusy(true);
    setError(null);
    setSavedMessage(null);
    try {
      const placements = await apiFetch<{ items: ExhibitionPlacement[] }>(`/api/exhibitions/${encodeURIComponent(id)}/placements`);
      const updated = await apiFetch<Exhibition>(`/api/exhibitions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ roomTemplateId, scene: replacementScene, wallSegments: [] }),
      });
      cameraPoseRef.current = initialEditorCameraPose(replacementScene, roomTemplateId);
      dispatch({ type: "load", scene: replacementScene });
      setSavedScene(replacementScene);
      setExhibition(updated);
      setDefineSpaceMode(nextMode);
      setSelectedPathId(null);
      setSelectedGuidedPointId(null);
      setPlacementTarget(null);
      failedAutoSaveScene.current = null;

      const deletions = await Promise.allSettled(placements.items.map((placement) =>
        apiFetch(`/api/exhibitions/${encodeURIComponent(id)}/placements/${encodeURIComponent(placement.id)}`, { method: "DELETE" }),
      ));
      sharedPlacementsResource.refresh();
      setSelectedPremadeModel(null);
      setConfirmingRoomReplacement(false);
      setConfirmingCustomReplacement(false);
      setConfirmReplaceChecked(false);
      if (deletions.some((result) => result.status === "rejected")) {
        setError("Room changed, but some placed artworks could not be removed. Review Add Content.");
      } else {
        setSavedMessage(nextMode === "custom" ? "Custom room started" : "Room replaced");
      }
    } catch (replaceError) {
      setError(errorMessage(replaceError));
    } finally {
      setBusy(false);
    }
  }

  async function replaceWithPremadeRoom(model: PremadeStructureModel) {
    const initialScene = createDefaultScene();
    const replacementScene: ExhibitionSceneDocument = {
      ...initialScene,
      ...(model.viewerSpawnPosition ? { viewerSpawn: { levelId: initialScene.levels[0].id, position: [...model.viewerSpawnPosition] as [number, number], cameraYaw: 0 } } : {}),
      levels: initialScene.levels.map((level) => ({
        ...level,
        floor: {
          width: model.dimensionsMeters?.[0] ?? level.floor.width,
          depth: model.dimensionsMeters?.[2] ?? level.floor.depth,
        },
      })),
    };
    await replaceRoom(model.id, replacementScene, "premade");
  }

  async function replaceWithCustomRoom() {
    await replaceRoom(EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, createDefaultScene(), "custom");
  }

  function handleGroundPointerUp(point: [number, number]) {
    if (state.tool === "wall") {
      dispatch({ type: "finish-wall-draw", point: clampPointToWorkspace(point) });
    }
    setSavedMessage(null);
  }

  function handleGroundPointerCancel() {
    dispatch({ type: "cancel-wall" });
    setSavedMessage(null);
  }

  function handlePlaceDoor(event: ThreeEvent<PointerEvent>, wall: SceneWall) {
    const length = wallLength(wall);
    if (!length) return;
    const directionX = (wall.end[0] - wall.start[0]) / length;
    const directionZ = (wall.end[1] - wall.start[1]) / length;
    const along = (event.point.x - wall.start[0]) * directionX + (event.point.z - wall.start[1]) * directionZ;
    dispatch({ type: "place-door", wallId: wall.id, along, doorType });
    setSavedMessage(null);
  }

  function handleBeginWallEndpointDrag(wallId: string) {
    dispatch({ type: "begin-wall-drag", wallId });
    setSavedMessage(null);
  }

  function handleMoveWallEndpoint(wallId: string, endpoint: WallEndpoint, point: [number, number]) {
    dispatch({ type: "preview-wall-endpoint", wallId, endpoint, point: clampPointToWorkspace(snapPoint(point)) });
  }

  function handleEndWallEndpointDrag() {
    dispatch({ type: "end-wall-drag" });
  }

  function handlePlaceWindow(event: ThreeEvent<PointerEvent>, wall: SceneWall) {
    const length = wallLength(wall);
    if (!length) return;
    const directionX = (wall.end[0] - wall.start[0]) / length;
    const directionZ = (wall.end[1] - wall.start[1]) / length;
    const along = (event.point.x - wall.start[0]) * directionX + (event.point.z - wall.start[1]) * directionZ;
    dispatch({ type: "place-window", wallId: wall.id, along, windowType });
    setSavedMessage(null);
  }

  const sharedArtworkContent = (() => {
    const canSelectArtwork = activeStep === 0 && state.tool === "select" && !previewMode && !busy && exhibition && !isGroupExhibition(exhibition.type);
    const elevationByLevelId = new Map(state.scene.levels.map((level) => [level.id, level.elevation]));
    const elevationByWallId = new Map(state.scene.walls.map((wall) => [wall.id, elevationByLevelId.get(wall.levelId) ?? activeLevel?.elevation ?? 0]));
    return (
      <>
        {(sharedPlacementsResource.data?.items ?? []).flatMap((placement) => {
          const artwork = sharedArtworksById.get(placement.artworkId);
          return artwork ? (
            <ArtworkMesh
              key={placement.id}
              wallId={placement.wallId}
              position={[placement.positionX, (elevationByWallId.get(groupSlotWallId(placement.wallId) ?? "") ?? activeLevel?.elevation ?? 0) + placement.positionY, placement.positionZ]}
              rotation={[
                (placement.rotationX * Math.PI) / 180,
                (placement.rotationY * Math.PI) / 180,
                (placement.rotationZ * Math.PI) / 180,
              ]}
              widthMeters={(artwork.widthCm / 100) * placement.scale}
              heightMeters={(artwork.heightCm / 100) * placement.scale}
              imageUrl={artwork.imageUrl}
              frameColor={frameColorFor(placement.frameStyle)}
              onSelect={canSelectArtwork ? () => void selectWorkflowStep(2, { id: placement.id, kind: "catalog" }) : undefined}
            />
          ) : [];
        })}
        {(state.scene.imagePlacements ?? []).map((image) => (
          <ArtworkMesh
            key={`uploaded-${image.id}`}
            wallId={image.wallId}
            position={[image.positionX, (elevationByWallId.get(image.wallId) ?? activeLevel?.elevation ?? 0) + image.positionY, image.positionZ]}
            rotation={[(image.rotationX ?? 0) * Math.PI / 180, image.rotationY * Math.PI / 180, (image.rotationZ ?? 0) * Math.PI / 180]}
            widthMeters={image.widthMeters}
            heightMeters={image.heightMeters}
            imageUrl={image.imageUrl}
            frameColor="#2a2622"
            onSelect={canSelectArtwork ? () => void selectWorkflowStep(2, { id: image.id, kind: "upload" }) : undefined}
          />
        ))}
      </>
    );
  })();

  if (loading) {
    return <div className="rounded-xl border border-border bg-surface p-8 text-body-sm text-muted-foreground">Loading exhibition editor…</div>;
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-surface p-8">
        <p className="text-body-sm text-destructive-foreground">{loadError}</p>
        <Button className="mt-4" variant="outline" onClick={() => setReloadToken((token) => token + 1)}>Retry</Button>
      </div>
    );
  }

  return (
    <section className="fixed inset-0 z-[100] flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#999ba1] text-foreground">
      <div className={`flex h-9 shrink-0 items-center justify-center gap-3 bg-[#11143d] px-3 text-xs text-white ${previewMode ? "hidden" : ""}`}>
        <span className="font-semibold tracking-wide">EXHIBITION STUDIO</span>
        <span className="text-white/50">·</span>
        <span role={error ? "alert" : "status"} className="truncate text-white/75" title={error ?? undefined}>{busy ? "Saving…" : error ? error : dirty ? "Changes pending" : savedMessage ?? "Draft workspace"}</span>
      </div>
      <header className={`z-10 flex min-h-[68px] shrink-0 flex-wrap items-center gap-3 border-b border-border bg-background px-3 py-2 shadow-sm sm:px-5 ${previewMode ? "hidden" : ""}`}>
        <Button type="button" size="icon" variant="ghost" aria-label="Back to exhibitions" disabled={busy} onClick={() => void leaveEditor()} className="text-foreground hover:bg-muted">
          <ArrowLeft className="size-4" />
        </Button>
        <div className="flex items-center gap-2 border-r border-border pr-4">
          <span className="grid size-9 place-items-center rounded-lg bg-[#168fe2] text-white"><Box className="size-5" /></span>
          <span className="text-lg font-semibold tracking-tight text-foreground">atelier</span>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:flex-none">
          <div className="flex min-w-0 max-w-64 items-center gap-2 rounded-md border border-border bg-background px-3 py-2 shadow-inner">
            <span className="truncate text-sm font-medium text-foreground">{exhibitionTitle}</span>
            <Badge variant="outline" className="shrink-0 border-warning-foreground bg-warning-soft px-1.5 py-0 text-[10px] text-warning-foreground">{exhibition?.status ?? "Draft"}</Badge>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })} aria-label="Undo" className="border-border bg-background text-foreground"><Undo2 className="size-4" /></Button>
          <Button variant="outline" size="sm" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })} aria-label="Redo" className="border-border bg-background text-foreground"><Redo2 className="size-4" /></Button>
          <Button variant="outline" size="sm" onClick={() => setPreviewMode(true)} className="border-border bg-background text-foreground"><Eye className="size-4" />Preview</Button>
          <Button size="sm" disabled={busy || !dirty} onClick={() => void saveScene()} className="bg-[#168fe2] text-white hover:bg-[#087bc8]"><Save className="size-4" />{busy ? "Saving…" : "Save"}</Button>
        </div>
      </header>

      <FitzPaintingModeContext.Provider value={isGroupExhibition(exhibition?.type) || !state.scene.builtinArtworks}>
      <SharedEditorLayout previewMode={previewMode} onExitPreview={() => setPreviewMode(false)}>
      {activeStep === 0 ? (
        <ExhibitionEditorStepLayout
          workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void selectWorkflowStep(step)} />}
          previewMode={previewMode}
          canvas={
            <>

            {!previewMode ? <div className="pointer-events-none absolute left-4 top-4 on-canvas rounded-md border border-border bg-surface/90 px-3 py-2 text-caption text-muted-foreground">
              <p>{state.tool === "wall" ? "Click and drag on the grid or a wall endpoint to connect walls" : state.tool === "door" ? "Select a door type, then click a wall to place it" : state.tool === "window" ? "Select a wall to add a window" : state.tool === "stair" ? "Click the grid to place stairs" : "Select an object to edit it ? W: Move ? E: Rotate"}{state.pendingWallStart ? " · Release to create the wall" : ""}</p>
              <p className="mt-1">Left click select · Alt+left-drag orbit · middle-drag pan · right mouse + W/A/S/D fly · Q down / E up · Shift for 2× speed</p>
            </div> : null}

            {previewMode ? <button type="button" onClick={() => setPreviewMode(false)} className="absolute right-4 top-4 rounded-full bg-slate-900/80 px-4 py-2 text-sm font-medium text-white shadow-lg">Exit preview</button> : null}

            </>
          }
         viewport={<ExhibitionEditorViewport
                level={activeLevel}
                scene={state.scene}
                sceneContent={sharedArtworkContent}
                walls={activeWalls}
                doors={activeDoors}
                windows={activeWindows}
                stairs={activeStairs}
                roofLoops={allRoofLoops}
                showCeilings={previewMode}
                roomTemplateId={exhibition?.roomTemplateId}
                style={sceneStyle}
                cameraPoseRef={cameraPoseRef}
                tool={state.tool}
                readOnly={previewMode}
                onDeselect={() => { setSelectedStructure(null); dispatch({ type: "select-wall", wallId: null }); }}
                selectedStructure={selectedStructure}
                onSelectStructure={state.tool === "select" && !previewMode ? selectStructure : undefined}
                showLightMarkers={!previewMode}
                onSelectLight={state.tool === "select" && !previewMode && !busy
                  ? (id) => { if (state.scene.lights?.some((light) => light.id === id && light.levelId === activeLevel.id)) void selectWorkflowStep(1, { id, kind: "light" }); }
                  : undefined}
                onSelectDecoration={state.tool === "select" && !previewMode && !busy
                  ? (id) => void selectWorkflowStep(1, { id, kind: "decoration" }) : undefined}
                onOpeningMove={(kind, id, along) => dispatch({ type: "move-opening", kind, id, along })}
                onStairTransform={(id, position, rotationY) => dispatch({ type: "transform-stair", id, position, rotationY })}
                wallTransformMode={wallTransformMode}
                onWallTransformCommit={(wallId, patch) => dispatch({ type: "update-wall", wallId, patch })}
                onBeginTransform={() => dispatch({ type: "begin-transform" })}
                onEndTransform={handleEndWallEndpointDrag}
                selectedWallId={state.selectedWallId}
                onSelectWall={(wallId) => { setSelectedStructure(null); setCustomComponent("walls"); setWallTransformMode("translate"); dispatch({ type: "set-tool", tool: "select" }); dispatch({ type: "select-wall", wallId }); }}
                onGroundPointerDown={handleGroundPointerDown}
                onGroundPointerUp={handleGroundPointerUp}
                onGroundPointerCancel={handleGroundPointerCancel}
                placementPreview={busy ? undefined : state.tool === "door" ? { kind: "door", type: doorType } : state.tool === "window" ? { kind: "window", type: windowType } : state.tool === "stair" ? { kind: "stair", type: stairType } : undefined}
                onPlaceDoor={handlePlaceDoor}
                onPlaceWindow={handlePlaceWindow}
                onBeginWallEndpointDrag={handleBeginWallEndpointDrag}
                onMoveWallEndpoint={handleMoveWallEndpoint}
                onEndWallEndpointDrag={handleEndWallEndpointDrag}
              />}>
            <div className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-medium text-foreground">Define Space</h2>
                <p className="mt-1 text-caption text-muted-foreground">{defineSpaceMode === "premade" ? "Choose a room model or add a wall layout." : "Draw and edit walls on the workspace."}</p>
              </div>
              <Badge variant="outline" className="capitalize">{exhibition?.status ?? "draft"}</Badge>
            </div>

            <div className="mt-4 grid grid-cols-2 rounded-md border border-border bg-background p-1" role="tablist" aria-label="Space setup mode">
              {(["premade", "custom"] as const).map((mode) => <button key={mode} type="button" role="tab" aria-selected={defineSpaceMode === mode} onClick={() => {
                if (mode === "custom" && getExhibitionRoomOption(exhibition?.roomTemplateId)?.modelFile) {
                  setConfirmReplaceChecked(false);
                  setConfirmingCustomReplacement(true);
                } else {
                  setDefineSpaceMode(mode);
                }
              }} className={`rounded px-3 py-2 text-caption ${defineSpaceMode === mode ? "bg-[#11143d] text-white" : "text-muted-foreground hover:bg-muted"}`}>{mode === "premade" ? "Select Pre-made" : "Create Custom"}</button>)}
            </div>

            {defineSpaceMode === "premade" ? (
              <div className="mt-4 grid gap-3">
                <p className="text-caption text-muted-foreground">Choose a local room model to preview it in the editor and exhibition.</p>
                <div className="grid grid-cols-2 gap-2">
                  {PREMADE_STRUCTURE_MODELS.map((model) => {
                    const selected = exhibition?.roomTemplateId === model.id;
                    return <button key={model.id} type="button" aria-pressed={selected} disabled={busy} onClick={() => { setSelectedPremadeModel(model); setConfirmingRoomReplacement(false); }} className={`overflow-hidden rounded-lg border text-left transition-colors disabled:opacity-50 ${selected ? "border-foreground ring-2 ring-foreground" : "border-border hover:border-foreground"}`}>
                      {model.thumbnailFile ? <span className="relative block h-24 bg-muted"><Image src={`/pre-made-models/${model.thumbnailFile}`} alt="" fill sizes="180px" className="object-cover" /></span> : null}
                      <span className="block p-2"><span className="block text-body-sm font-medium text-foreground">{model.name}</span><span className="mt-1 block text-caption text-muted-foreground">{model.description}</span></span>
                    </button>;
                  })}
                </div>

              </div>
            ) : (
              <>
              <div className="mt-4">
                <LevelControls
                  levels={state.scene.levels}
                  activeLevelId={state.scene.activeLevelId}
                  onSelect={(levelId) => dispatch({ type: "set-active-level", levelId })}
                  onAdd={() => dispatch({ type: "add-level" })}
                  onRemove={removeActiveLevel}
                />
              </div>
              <Button className="mt-3" size="sm" variant="outline" aria-pressed={state.tool === "select"} onClick={() => selectTool("select")}>Select objects (V)</Button>
              <div className="mt-4 grid grid-cols-4 gap-1" role="tablist" aria-label="Space components">
                {(["walls", "doors", "windows", "stairs"] as const).map((component) => <button key={component} type="button" role="tab" aria-selected={customComponent === component} onClick={() => { setCustomComponent(component); selectTool("select"); }} className={`rounded-md border px-1 py-2 text-caption capitalize ${customComponent === component ? "border-foreground bg-muted text-foreground" : "border-border bg-background text-muted-foreground"}`}>{component}</button>)}
              </div>

            {customComponent === "doors" ? (
              <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-body-sm font-medium text-foreground">Door type</p>
                <p className="mt-1 text-caption text-muted-foreground">Doors snap to the wall under the cursor.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["single", "double"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={doorType === type && state.tool === "door"}
                      onClick={() => { setDoorType(type); selectTool("door"); }}
                      className={`rounded-md border p-3 text-left transition-colors ${doorType === type && state.tool === "door" ? "border-primary bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground hover:text-foreground"}`}
                    >
                      <span className="block text-body-sm font-medium capitalize">{type}</span>
                      <span className="mt-1 block text-caption">{type === "single" ? "One leaf" : "Two leaves"}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {customComponent === "doors" && activeDoors.length ? <div className="mt-3 grid gap-1">{activeDoors.map((door) => <button key={door.id} type="button" aria-pressed={selectedDoor?.id === door.id} onClick={() => selectStructure("door", door.id)} className="rounded border border-border bg-background p-2 text-left text-caption capitalize">{door.type} | Wall {activeWalls.findIndex((wall) => wall.id === door.wallId) + 1}</button>)}</div> : null}

            {customComponent === "walls" ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" aria-pressed={state.tool === "wall"} onClick={() => selectTool("wall")} className={`rounded-lg border bg-background p-3 text-left ${state.tool === "wall" ? "border-foreground ring-1 ring-foreground" : "border-border"}`}><Plus className="size-4 text-foreground" /><span className="mt-2 block text-body-sm font-medium">Draw wall</span><span className="text-caption text-muted-foreground">0.5 m snap</span></button>
              </div>
            ) : null}

            {customComponent === "windows" ? (
              <div className="mt-3 rounded-lg border border-border bg-background p-3">
                <p className="text-caption text-muted-foreground">Select a window type, then click a wall to place it.</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {WINDOW_OPTIONS.map((option) => (
                    <button key={option.type} type="button" aria-pressed={windowType === option.type && state.tool === "window"} onClick={() => { setWindowType(option.type); selectTool("window"); }} className={`rounded-md border p-2 text-center ${windowType === option.type && state.tool === "window" ? "border-foreground ring-2 ring-foreground" : "border-border"}`}>
                      <svg aria-hidden="true" viewBox="0 0 64 52" className="mx-auto h-12 w-14">
                        <path d="M9 8h46v38H9z" fill="#f1f2f3" stroke="#cbd5e1" />
                        <rect x={option.type === "panoramic" ? 15 : option.type === "top" ? 19 : 25} y={option.type === "top" ? 12 : option.type === "panoramic" ? 20 : 17} width={option.type === "panoramic" ? 34 : option.type === "top" ? 26 : 14} height={option.type === "top" ? 8 : option.type === "panoramic" ? 15 : 20} fill="#cbdde4" stroke="#a98f75" strokeWidth="2" />
                      </svg>
                      <span className="mt-1 block text-caption">{option.name}</span>
                    </button>
                  ))}
                </div>
                {activeWindows.length ? <div className="mt-3 grid gap-1 border-t border-border pt-2">{activeWindows.map((window) => <div key={window.id} className="flex items-center justify-between text-caption"><button type="button" aria-pressed={selectedWindow?.id === window.id} onClick={() => selectStructure("window", window.id)} className="capitalize text-foreground">{window.type} · Wall {activeWalls.findIndex((wall) => wall.id === window.wallId) + 1}</button><button type="button" aria-label={`Remove ${window.type} window`} onClick={() => dispatch({ type: "delete-window", windowId: window.id })} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button></div>)}</div> : null}
              </div>
            ) : null}
            {customComponent === "stairs" ? (
              <div className="mt-3 rounded-lg border border-border bg-background p-3">
                <p className="text-caption text-muted-foreground">Select a stair type, then click the grid to place it.</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {STAIR_OPTIONS.map((option) => (
                    <button key={option.type} type="button" aria-pressed={stairType === option.type && state.tool === "stair"} onClick={() => { setStairType(option.type); selectTool("stair"); }} className={`rounded-md border p-2 text-center ${stairType === option.type && state.tool === "stair" ? "border-foreground ring-2 ring-foreground" : "border-border"}`}>
                      <svg aria-hidden="true" viewBox="0 0 100 72" className="mx-auto h-12 w-16"><path d={option.path} fill="none" stroke="#8798a5" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" /></svg>
                      <span className="mt-1 block text-caption">{option.name}</span>
                    </button>
                  ))}
                </div>
                {activeStairs.length ? <div className="mt-3 grid gap-1 border-t border-border pt-2">{activeStairs.map((stair) => <div key={stair.id} className="flex items-center justify-between text-caption"><button type="button" aria-pressed={selectedStair?.id === stair.id} onClick={() => selectStructure("stair", stair.id)} className="capitalize text-foreground">{STAIR_OPTIONS.find((option) => option.type === stair.type)?.name ?? stair.type}</button><button type="button" aria-label={`Remove ${stair.type} stairs`} onClick={() => dispatch({ type: "delete-stair", stairId: stair.id })} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button></div>)}</div> : null}
              </div>
            ) : null}

            {selectedStructure && (selectedDoor || selectedWindow || selectedStair) ? (
              <div className="mt-5 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-foreground">Selected {selectedStructure.kind}</h3>
                  <Button size="icon" variant="ghost" aria-label={`Delete selected ${selectedStructure.kind}`} onClick={deleteSelection}><Trash2 className="size-4" /></Button>
                </div>
                <p className="mt-1 text-caption text-muted-foreground">W: Move | E: Rotate | Delete: Remove</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {selectedDoor ? <>
                    <label className="grid gap-1 text-caption text-muted-foreground">Type<select aria-label="Door type" value={selectedDoor.type} onChange={(event) => dispatch({ type: "move-opening", kind: "door", id: selectedDoor.id, along: selectedDoor.along, doorType: event.target.value as ExhibitionDoorType })}>{["single", "double"].map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
                    <NumberField label="Along wall (m)" value={selectedDoor.along} onChange={(along) => dispatch({ type: "move-opening", kind: "door", id: selectedDoor.id, along })} />
                  </> : null}
                  {selectedWindow ? <>
                    <label className="grid gap-1 text-caption text-muted-foreground">Type<select aria-label="Window type" value={selectedWindow.type} onChange={(event) => dispatch({ type: "move-opening", kind: "window", id: selectedWindow.id, along: selectedWindow.along, windowType: event.target.value as ExhibitionSceneWindowType })}>{WINDOW_OPTIONS.map((option) => <option key={option.type} value={option.type}>{option.name}</option>)}</select></label>
                    <NumberField label="Along wall (m)" value={selectedWindow.along} onChange={(along) => dispatch({ type: "move-opening", kind: "window", id: selectedWindow.id, along })} />
                  </> : null}
                  {selectedStair ? <>
                    <label className="col-span-2 grid gap-1 text-caption text-muted-foreground">Connect to floor<select aria-label="Stair destination floor" value={selectedStair.toLevelId ?? ""} onChange={(event) => dispatch({ type: "transform-stair", id: selectedStair.id, position: selectedStair.position, rotationY: selectedStair.rotationY ?? 0, toLevelId: event.target.value || null })}><option value="">Decorative (no floor connection)</option>{state.scene.levels.filter((level) => level.elevation > (activeLevel?.elevation ?? 0)).sort((a, b) => a.elevation - b.elevation).slice(0, 1).map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
                    <p className="col-span-2 text-caption text-muted-foreground">Connected stairs climb to the next floor. Keep both landings clear.</p>
                    <label className="grid gap-1 text-caption text-muted-foreground">Type<select aria-label="Stair type" value={selectedStair.type} onChange={(event) => dispatch({ type: "transform-stair", id: selectedStair.id, position: selectedStair.position, rotationY: selectedStair.rotationY ?? 0, stairType: event.target.value as ExhibitionSceneStairType })}>{STAIR_OPTIONS.map((option) => <option key={option.type} value={option.type}>{option.name}</option>)}</select></label>
                    <NumberField label="Position X (m)" value={selectedStair.position[0]} onChange={(value) => dispatch({ type: "transform-stair", id: selectedStair.id, position: [value, selectedStair.position[1]], rotationY: selectedStair.rotationY ?? 0 })} />
                    <NumberField label="Position Z (m)" value={selectedStair.position[1]} onChange={(value) => dispatch({ type: "transform-stair", id: selectedStair.id, position: [selectedStair.position[0], value], rotationY: selectedStair.rotationY ?? 0 })} />
                    <NumberField label="Rotation (degrees)" value={(selectedStair.rotationY ?? 0) * 180 / Math.PI} onChange={(value) => dispatch({ type: "transform-stair", id: selectedStair.id, position: selectedStair.position, rotationY: value * Math.PI / 180 })} />
                  </> : null}
                </div>
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-caption text-muted-foreground">
              Fixed workspace: <span className="font-medium text-foreground">50 × 50 m</span> · 5 m grid sections · 0.5 m snap
            </div>

            {state.pendingWallStart ? (
              <div className="mt-3 flex items-center justify-between rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-caption text-primary">
                <span>Wall start: {state.pendingWallStart.join(", ")}</span>
                <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "cancel-wall" })}>Cancel</Button>
              </div>
            ) : null}

            {customComponent === "walls" ? (selectedWall ? (
              <div className="mt-5 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-medium text-foreground">Selected wall</h3>
                    <p className="text-caption text-muted-foreground">Edit its geometry in metres.</p>
                  </div>
                  <Button size="icon" variant="ghost" aria-label="Delete selected wall" onClick={() => dispatch({ type: "delete-selected" })}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <NumberField label="Start X" value={selectedWall.start[0]} onChange={(value) => updateSelectedWall({ start: [value, selectedWall.start[1]] })} />
                  <NumberField label="Start Z" value={selectedWall.start[1]} onChange={(value) => updateSelectedWall({ start: [selectedWall.start[0], value] })} />
                  <NumberField label="End X" value={selectedWall.end[0]} onChange={(value) => updateSelectedWall({ end: [value, selectedWall.end[1]] })} />
                  <NumberField label="End Z" value={selectedWall.end[1]} onChange={(value) => updateSelectedWall({ end: [selectedWall.end[0], value] })} />
                  <NumberField label="Height" value={selectedWall.height} onChange={(value) => updateSelectedWall({ height: Math.max(0.1, value) })} />
                  <NumberField label="Thickness" value={selectedWall.thickness} onChange={(value) => updateSelectedWall({ thickness: Math.max(0.01, value) })} />
                </div>
              </div>
            ) : (
              <div className="mt-5 border-t border-border pt-4 text-caption text-muted-foreground">
                Select a wall to edit its endpoints, height, or thickness.
              </div>
            )) : null}
              </>
            )}

            {state.structureError ? <p role="alert" className="mt-4 text-caption text-destructive-foreground">{state.structureError}</p> : null}
            {error ? <p className="mt-4 text-caption text-destructive-foreground">{error}</p> : null}
            {savedMessage ? <p className="mt-4 text-caption text-primary">{savedMessage}</p> : null}
            <p className="mt-5 text-caption text-muted-foreground">{activeWalls.length} wall{activeWalls.length === 1 ? "" : "s"} · {activeDoors.length} door{activeDoors.length === 1 ? "" : "s"} on this level · 50 × 50 m workspace · 0.5 m snap</p>
            </div>
        </ExhibitionEditorStepLayout>
      ) : activeStep === 1 ? (
        activeLevel ? (
          <ShapeStyleStep
            initialSelection={objectToSelect?.kind === "light" || objectToSelect?.kind === "decoration"
              ? { id: objectToSelect.id, kind: objectToSelect.kind } : null}
            scene={state.scene}
            sceneContent={sharedArtworkContent}
            level={activeLevel}
            walls={activeWalls}
            placementWalls={contentWalls}
            placementOnlyWallIds={placementOnlyWalls.map((wall) => wall.id)}
            doors={activeDoors}
            windows={activeWindows}
            stairs={activeStairs}
            roofLoops={allRoofLoops}
            roomTemplateId={exhibition?.roomTemplateId ?? "white-cube"}
            style={sceneStyle}
            cameraPoseRef={cameraPoseRef}
            onChange={updateSceneStyle}
            onLightsChange={(lights) => dispatch({ type: "update-lights", lights })}
            onDecorationsChange={(decorations) => dispatch({ type: "update-decorations", decorations })}
            onPaintWall={paintWallWallpaper}
            activeStep={activeStep}
            busy={busy}
            onSelectStep={selectWorkflowStep}
            previewMode={previewMode}
            onExitPreview={() => setPreviewMode(false)}
          />
        ) : null
      ) : activeStep === 2 ? (
        isGroupExhibition(exhibition?.type) && activeLevel ? (
          <ExhibitionEditorStepLayout
            workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void selectWorkflowStep(step)} />}
            canvas={null}
            viewport={<ExhibitionEditorViewport
              level={activeLevel}
              scene={state.scene}
              sceneContent={sharedArtworkContent}
              walls={activeWalls}
              doors={activeDoors}
              windows={activeWindows}
              stairs={activeStairs}
              roofLoops={allRoofLoops}
              showCeilings={false}
              roomTemplateId={exhibition.roomTemplateId}
              style={sceneStyle}
              readOnly
              cameraPoseRef={cameraPoseRef}
              selectedWallId={null}
              onSelectWall={() => undefined}
              onGroundPointerDown={() => false}
              onGroundPointerUp={() => undefined}
              onGroundPointerCancel={() => undefined}
              onBeginWallEndpointDrag={() => undefined}
              onMoveWallEndpoint={() => undefined}
              onEndWallEndpointDrag={() => undefined}
            />}>
            {exhibition.type === "private"
              ? <PrivateGroupSettings key={exhibition.id} exhibition={exhibition} />
              : <GroupExhibitionSettings key={exhibition.id} exhibition={exhibition} artworkTitles={sharedArtworkTitles} onChanged={setExhibition} onContributionsChanged={sharedPlacementsResource.refresh} />}
          </ExhibitionEditorStepLayout>
        ) : activeLevel ? (
          <AddContentStep
              previewMode={previewMode}
              workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void selectWorkflowStep(step)} />}
              exhibitionId={id}
              contentKind={exhibition?.contentKind}
              initialArtworks={sharedArtworksResource.data?.items}
              initialPlacements={sharedPlacementsResource.data?.items}
              initialSelection={objectToSelect?.kind === "catalog" || objectToSelect?.kind === "upload"
                ? { id: objectToSelect.id, kind: objectToSelect.kind } : null}
              cameraPoseRef={cameraPoseRef}
              roomTemplateId={exhibition?.roomTemplateId ?? "white-cube"}
              level={activeLevel}
              walls={contentWalls}
              placementOnlyWallIds={placementOnlyWalls.map((wall) => wall.id)}
              roofLoops={allRoofLoops}
              style={sceneStyle}
              imagePlacements={state.scene.imagePlacements}
              scene={state.scene}
              onImagePlacementsChange={updateImagePlacements}
              onSaveScene={saveScene}
            />
        ) : null
      ) : activeStep === 3 ? (
        activeLevel ? (
          <ExhibitionEditorStepLayout
            workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void selectWorkflowStep(step)} />}
            canvas={null}
           viewport={<ExhibitionEditorViewport
                level={activeLevel}
                scene={state.scene}
                sceneContent={sharedArtworkContent}
                walls={activeWalls}
                doors={activeDoors}
                windows={activeWindows}
                stairs={activeStairs}
                roofLoops={allRoofLoops}
                showCeilings={false}
                roomTemplateId={exhibition?.roomTemplateId}
                style={sceneStyle}
                readOnly
                cameraPoseRef={cameraPoseRef}
                groundPlacementEnabled={Boolean(placementTarget) || placingSpawn}
                guidedPoints={pathsTab === "spawn" ? viewerSpawn?.levelId === activeLevel.id ? [{ id: "viewer-start", pathId: "", title: "Viewer Start", order: 1, position: viewerSpawn.position, selected: spawnSelected }] : [] : levelGuidedPaths.flatMap((path) => path.points.flatMap((point) => point.position ? [{ id: point.id, pathId: path.id, title: point.title, order: point.order, position: point.position, selected: placementTarget?.pointId === point.id || selectedGuidedPoint?.id === point.id }] : []))}
                guidedCameraPoint={selectedGuidedCamera}
                guidedCameraMode={guidedCameraMode}
                onGuidedCameraModeChange={setGuidedCameraMode}
                onSelectGuidedPoint={placementTarget || placingSpawn ? undefined : selectGuidedPoint}
                onDeselect={() => { setSelectedGuidedPointId(null); setSpawnSelected(false); }}
                onDeselectGuidedPoint={() => { setSelectedGuidedPointId(null); setSpawnSelected(false); }}
                onGuidedCameraRotationCommit={commitGuidedCameraRotation}
                onGuidedCameraHeightPreview={setGuidedHeightPreview}
                onGuidedCameraMoveCommit={commitGuidedCameraMove}
                selectedWallId={null}
                onSelectWall={() => undefined}
                onGroundPointerDown={handleGroundPointerDown}
                onGroundPointerUp={() => undefined}
                onGroundPointerCancel={() => undefined}
                onBeginWallEndpointDrag={() => undefined}
                onMoveWallEndpoint={() => undefined}
                onEndWallEndpointDrag={() => undefined}
              />}>
              <CreatePathsStep
                tab={pathsTab}
                onTabChange={(tab) => { setPathsTab(tab); setPlacingSpawn(false); setSpawnSelected(false); setPlacementTarget(null); setSelectedGuidedPointId(null); }}
                spawn={viewerSpawn}
                spawnSelected={spawnSelected}
                placingSpawn={placingSpawn}
                spawnError={spawnError}
                levels={state.scene.levels}
                onSelectLevel={(levelId) => { dispatch({ type: "set-active-level", levelId }); setSpawnSelected(false); setPlacingSpawn(false); }}
                onSelectSpawn={selectViewerSpawn}
                onPlaceSpawn={() => { setPlacingSpawn((placing) => !placing); setSpawnSelected(false); setPlacementTarget(null); }}
                onUpdateSpawn={updateViewerSpawn}
                exhibitionId={id}
                paths={state.scene.guidedPaths ?? []}
                levelId={activeLevel.id}
                selectedPathId={selectedPathId}
                selectedPointId={selectedGuidedPoint?.id ?? null}
                cameraHeightPreview={guidedHeightPreview}
                cameraMode={guidedCameraMode}
                onRotatePoint={(pointId) => {
                  selectGuidedPoint(activeGuidedPath?.id ?? "", pointId);
                  setGuidedCameraMode(selectedGuidedPoint?.id === pointId && guidedCameraMode === "rotate" ? "translate" : "rotate");
                }}
                placementTarget={placementTarget}
                onSelectPath={setSelectedPathId}
                onCreatePath={createGuidedPath}
                onUpdatePath={updateGuidedPath}
                onDeletePath={deleteGuidedPath}
                onCreatePoint={createGuidedPoint}
                onUpdatePoint={updateGuidedPoint}
                onDeletePoint={deleteGuidedPoint}
                onSelectPoint={(pointId) => selectGuidedPoint(activeGuidedPath?.id ?? "", pointId)}
                onRequestPlace={(pathId, pointId) => setPlacementTarget({ pathId, pointId })}
                onCancelPlacement={() => setPlacementTarget(null)}
              />
          </ExhibitionEditorStepLayout>
        ) : null
      ) : activeStep === 4 ? (
        activeLevel ? (
          <ExhibitionEditorStepLayout
            workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void selectWorkflowStep(step)} />}
            canvas={null}
           viewport={<ExhibitionEditorViewport
                level={activeLevel}
                scene={state.scene}
                sceneContent={sharedArtworkContent}
                walls={activeWalls}
                doors={activeDoors}
                windows={activeWindows}
                stairs={activeStairs}
                roofLoops={roofLoops}
                showCeilings={false}
                roomTemplateId={exhibition?.roomTemplateId}
                style={sceneStyle}
                readOnly
                cameraPoseRef={cameraPoseRef}
                selectedWallId={null}
                onSelectWall={() => undefined}
                onGroundPointerDown={() => false}
                onGroundPointerUp={() => undefined}
                onGroundPointerCancel={() => undefined}
                onBeginWallEndpointDrag={() => undefined}
                onMoveWallEndpoint={() => undefined}
                onEndWallEndpointDrag={() => undefined}
              />}>
            <PublishStep spawnError={spawnError} exhibition={exhibition} artworkCount={sharedArtworkCount} onPublished={(updated) => { setExhibition(updated); setExhibitionTitle(updated.title); }} />
          </ExhibitionEditorStepLayout>
        ) : null
      ) : (
        <div className="p-8 text-body-sm text-muted-foreground">
          {WORKFLOW_STEPS[activeStep]} isn&apos;t available yet — check back after Define Space, Shape Style, and Add Content.
        </div>
      )}
      </SharedEditorLayout>
      </FitzPaintingModeContext.Provider>
      {selectedPremadeModel || confirmingCustomReplacement ? (
        <DialogPrimitive.Root
          open
          onOpenChange={(open) => {
            if (open || busy) return;
            setSelectedPremadeModel(null);
            setConfirmingRoomReplacement(false);
            setConfirmingCustomReplacement(false);
            setConfirmReplaceChecked(false);
          }}
        >
          <DialogPrimitive.Portal container={portalContainer}>
            <DialogPrimitive.Overlay className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-[2px]" />
            <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-[121] max-h-[92dvh] w-[min(92vw,900px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-background p-5 text-foreground shadow-2xl sm:p-7">
              <DialogPrimitive.Close className="absolute right-4 top-4 grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label={confirmingRoomReplacement || confirmingCustomReplacement ? "Close room replacement confirmation" : "Close room details"}>
                <X className="size-5" />
              </DialogPrimitive.Close>
              {confirmingRoomReplacement || confirmingCustomReplacement ? (
                <>
                  <DialogPrimitive.Title className="pr-10 text-xl font-semibold text-destructive-foreground sm:text-2xl">{confirmingCustomReplacement ? "Delete the pre-made room?" : "Replace your current room?"}</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-4 max-w-2xl text-sm leading-6 text-foreground">
                    {confirmingCustomReplacement
                      ? "This permanently removes the current pre-made room and its layout, custom walls and finishes, doors, windows, stairs, uploaded images, tour paths, and placed artworks. You will start with an empty floor and can draw your own walls. This cannot be undone."
                      : "Replacing it permanently removes the current room layout, custom walls and finishes, doors, windows, stairs, uploaded images, tour paths, and placed artworks. This cannot be undone."}
                  </DialogPrimitive.Description>
                  {error ? <p role="alert" className="mt-3 text-sm text-destructive-foreground">{error}</p> : null}
                  <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-md border border-border bg-muted p-3 text-sm text-foreground">
                    <input type="checkbox" className="mt-0.5 size-4 accent-sky-600" checked={confirmReplaceChecked} onChange={(event) => setConfirmReplaceChecked(event.target.checked)} />
                    <span>{confirmingCustomReplacement ? "I understand this will permanently delete the pre-made room and its content." : "I understand this will permanently delete my current room and its content."}</span>
                  </label>
                  <div className="mt-6 flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="outline" disabled={busy} onClick={() => { setSelectedPremadeModel(null); setConfirmingRoomReplacement(false); setConfirmingCustomReplacement(false); setConfirmReplaceChecked(false); }}>Keep current</Button>
                    <Button type="button" disabled={!confirmReplaceChecked || busy || (!confirmingCustomReplacement && !selectedPremadeModel)} onClick={() => {
                      if (confirmingCustomReplacement) void replaceWithCustomRoom();
                      else if (selectedPremadeModel) void replaceWithPremadeRoom(selectedPremadeModel);
                    }} className="bg-rose-700 text-white hover:bg-rose-800">
                      {busy ? "Replacing…" : confirmingCustomReplacement ? "Delete and Start Custom" : "Delete and Replace"}
                    </Button>
                  </div>
                </>
              ) : selectedPremadeModel ? (
                <>
                  <DialogPrimitive.Title className="pr-10 text-2xl font-semibold text-foreground">Space details</DialogPrimitive.Title>
                  <div className="mt-4 grid gap-6 md:grid-cols-[1.25fr_1fr]">
                    <div className="relative aspect-[16/10] overflow-hidden rounded-lg bg-muted">
                      {selectedPremadeModel.thumbnailFile ? (
                        <Image src={`/pre-made-models/${selectedPremadeModel.thumbnailFile}`} alt={`${selectedPremadeModel.name} room preview`} fill priority sizes="(max-width: 768px) 90vw, 55vw" className="object-cover" />
                      ) : null}
                    </div>
                    <div className="flex flex-col">
                      <h2 className="text-lg font-semibold">{selectedPremadeModel.name}</h2>
                      <DialogPrimitive.Description className="mt-3 text-sm leading-6 text-foreground"><span className="font-medium">Description:</span> {selectedPremadeModel.description}</DialogPrimitive.Description>
                      <div className="mt-auto pt-6">
                        <h3 className="text-sm font-semibold">Available sizes</h3>
                        <div className="mt-2 rounded-md border border-foreground p-3">
                          <p className="font-medium">Default</p>
                          {selectedPremadeModel.dimensionsMeters ? <p className="mt-1 text-sm text-muted-foreground">{selectedPremadeModel.dimensionsMeters[0]} × {selectedPremadeModel.dimensionsMeters[1]} × {selectedPremadeModel.dimensionsMeters[2]} m</p> : null}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 flex justify-end">
                    <Button type="button" disabled={busy} onClick={() => { setConfirmReplaceChecked(false); setConfirmingRoomReplacement(true); }} className="bg-[#168fe2] text-white hover:bg-[#087bc8]">Place</Button>
                  </div>
                </>
              ) : null}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      ) : null}
    </section>
  );
}

function ShapeStyleStep({
  initialSelection,
  scene,
  sceneContent,
  level,
  walls,
  placementWalls,
  placementOnlyWallIds,
  doors,
  windows,
  stairs,
  roofLoops,
  roomTemplateId,
  style,
  onChange,
  onLightsChange,
  onDecorationsChange,
  onPaintWall,
  activeStep,
  busy,
  onSelectStep,
  previewMode,
  cameraPoseRef,
  onExitPreview,
}: {
  initialSelection?: { id: string; kind: "light" | "decoration" } | null;
  scene: ExhibitionSceneDocument;
  sceneContent: ReactNode;
  level: ExhibitionSceneLevel;
  walls: ExhibitionSceneWall[];
  placementWalls: ExhibitionSceneWall[];
  placementOnlyWallIds: string[];
  doors: ExhibitionSceneDoor[];
  windows: ExhibitionSceneWindow[];
  stairs: ExhibitionSceneStair[];
  roofLoops: DerivedRoofLoop[];
  roomTemplateId: string;
  style: ExhibitionSceneStyle;
  onChange: (patch: Partial<ExhibitionSceneStyle>) => void;
  onLightsChange: (lights: ExhibitionSceneLight[]) => void;
  onDecorationsChange: (decorations: ExhibitionSceneDecoration[]) => void;
  onPaintWall: (wallId: string, wallpaper: string) => void;
  activeStep: number;
  busy: boolean;
  onSelectStep: (step: number) => Promise<void>;
  previewMode: boolean;
  cameraPoseRef: { current: EditorCameraPose | null };
  onExitPreview: () => void;
}) {
  const [category, setCategory] = useState(initialSelection ? "Decorations" : "Surfaces");
  const [placingLight, setPlacingLight] = useState(false);
  const [selectedLightId, setSelectedLightId] = useState<string | null>(initialSelection?.kind === "light" ? initialSelection.id : null);
  const [placingDecoration, setPlacingDecoration] = useState<ExhibitionDecorationKind | null>(null);
  const [selectedDecorationId, setSelectedDecorationId] = useState<string | null>(initialSelection?.kind === "decoration" ? initialSelection.id : null);
  const [decorationTransformMode, setDecorationTransformMode] = useState<"translate" | "rotate">("translate");
  const lights = scene.lights ?? [];
  function changeLight(id: string, patch: Partial<ExhibitionSceneLight>) {
    onLightsChange(lights.map((light) => light.id === id ? { ...light, ...patch } : light));
  }
  function addLight(event: ThreeEvent<PointerEvent>, wall: SceneWall) {
    if (!placingLight || lights.length >= 32 || event.button !== 0 || event.altKey) return;
    const id = `light-${crypto.randomUUID()}`;
    const transform = lightAtWallPoint(wall, placementWalls, [event.point.x, event.point.y, event.point.z], level.elevation);
    onLightsChange([...lights, { id, levelId: level.id, type: "source", ...transform, color: "#ffe0ae", intensity: 18, distance: 10 }]);
    setSelectedLightId(id);
    setPlacingLight(false);
  }
  const decorations = scene.decorations ?? [];
  const decorating = category === "Decorations" && !previewMode;
  function placeDecoration(point: [number, number]) {
    if (!placingDecoration || decorations.length >= MAX_EXHIBITION_DECORATIONS) return;
    const id = `decoration-${crypto.randomUUID()}`;
    onDecorationsChange([...decorations, decorationAt(placingDecoration, level.id, point, id)]);
    setSelectedLightId(null);
    setSelectedDecorationId(id);
    setDecorationTransformMode("translate");
    setPlacingDecoration(null);
  }
  useEffect(() => {
    if (category !== "Decorations" || !selectedDecorationId || previewMode) return;
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== "w" && key !== "e") return;
      event.preventDefault();
      setDecorationTransformMode(key === "w" ? "translate" : "rotate");
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [category, selectedDecorationId, previewMode]);
  const [surfaceTool, setSurfaceTool] = useState("Tint");
  const [surfaceTarget, setSurfaceTarget] = useState<"wall" | "floor" | "ceiling">("wall");
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [wallpaperBrush, setWallpaperBrush] = useState<string | null>(null);
  const canSelectProps = !previewMode && !(wallpaperBrush && surfaceTarget === "wall")
    && !(decorating && (placingLight || placingDecoration));
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const [eraseProperties, setEraseProperties] = useState({ tint: true, wallpaper: false, material: true });
  const selectedSurface = ({
    wall: { label: "Wall", color: "wallColor", material: "wallMaterial", wallpaper: "wallWallpaper" },
    floor: { label: "Floor", color: "floorColor", material: "floorMaterial", wallpaper: "floorWallpaper" },
    ceiling: { label: "Ceiling", color: "ceilingColor", material: "ceilingMaterial", wallpaper: "ceilingWallpaper" },
  } as const)[surfaceTarget];
  const materialOptions: Array<{ value: ExhibitionSurfaceMaterial; label: string }> = [
    { value: "matte", label: "Matte" },
    { value: "satin", label: "Satin" },
    { value: "polished", label: "Polished" },
  ];
  const tintColors = [
    "#ffffff", "#090909", "#333333", "#666666", "#999999", "#d2d2d2", "#ff1717", "#14e52a",
    "#1000ff", "#075a7a", "#1da9dc", "#83cfe3", "#173c78", "#286dde", "#83a8df",
    "#29205f", "#5848b5", "#9080ce", "#562259", "#8c3da2", "#a574b1", "#842858",
    "#f04fb7", "#e89bc4", "#8d0642", "#df3667", "#f47eb2", "#8c120b", "#ed1b25",
    "#ff7d7d", "#99500c", "#ff9019", "#ffc17a", "#777500", "#ffdf00", "#f1e68d",
    "#4a641f", "#8bbd2d", "#b2d777", "#2d6628", "#59c849", "#a0d68d", "#176c4c",
    "#2bbf91", "#8bd8bd",
  ];
  const environmentPresets = [
    { name: "Neutral", color: "#bfc3c6", light: "#fff4e6", ambient: 0.8, key: 1 },
    { name: "Daylight", color: "#9fc5e8", light: "#ffffff", ambient: 1.2, key: 1.4 },
    { name: "Warm", color: "#b9aa96", light: "#ffe6bf", ambient: 0.7, key: 0.9 },
    { name: "Night", color: "#17181b", light: "#d2dcff", ambient: 0.28, key: 0.65 },
  ];

  async function uploadWallpaper(file?: File) {
    if (!file) return;
    setWallpaperError(null);
    if (!IMAGE_UPLOAD_ALLOWED_MIME_TYPES.includes(file.type as (typeof IMAGE_UPLOAD_ALLOWED_MIME_TYPES)[number])) {
      setWallpaperError("Choose a JPG, PNG, WebP, or AVIF image.");
      return;
    }
    if (file.size > IMAGE_UPLOAD_MAX_BYTES) {
      setWallpaperError("Wallpaper images must be 5 MB or smaller.");
      return;
    }

    setWallpaperBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const target = surfaceTarget;
      const response = await fetch("/api/uploads/image", { method: "POST", body });
      const payload = await response.json().catch(() => null) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) throw new Error(payload?.error ?? "Image upload failed.");
      if (target === "wall") setWallpaperBrush(payload.url);
      else onChange({ [selectedSurface.wallpaper]: payload.url });
    } catch (cause) {
      setWallpaperError(cause instanceof Error ? cause.message : "Image upload failed.");
    } finally {
      setWallpaperBusy(false);
    }
  }

  function chooseWallpaper(wallpaper: string) {
    if (surfaceTarget === "wall") setWallpaperBrush(wallpaper);
    else {
      setWallpaperBrush(null);
      onChange({ [selectedSurface.wallpaper]: wallpaper });
    }
  }

  function clearSurface() {
    const defaults = resolveSceneStyle(undefined, roomTemplateId);
    const patch: Partial<ExhibitionSceneStyle> = {};
    if (eraseProperties.tint) Object.assign(patch, { [selectedSurface.color]: defaults[selectedSurface.color as keyof ExhibitionSceneStyle] });
    if (eraseProperties.material) Object.assign(patch, { [selectedSurface.material]: defaults[selectedSurface.material as keyof ExhibitionSceneStyle] ?? defaults.wallMaterial });
    if (eraseProperties.wallpaper) Object.assign(patch, { [selectedSurface.wallpaper]: null });
    onChange(patch);
  }

  return (
    <ExhibitionEditorStepLayout
      workflowNavigation={<WorkflowNavigation activeStep={activeStep} busy={busy} onSelect={(step) => void onSelectStep(step)} />}
      previewMode={previewMode}
      canvas={
        <>

        {placingLight && category === "Decorations" && !previewMode ? <div className="pointer-events-none absolute left-4 top-4 rounded-md bg-slate-900/80 px-3 py-2 text-xs text-white">Click a wall where the light should shine.</div> : placingDecoration && decorating ? <div className="pointer-events-none absolute left-4 top-4 rounded-md bg-slate-900/80 px-3 py-2 text-xs text-white">Click the floor where the item should stand.</div> : wallpaperBrush && !previewMode ? <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-md border border-foreground/40 bg-slate-900/80 px-3 py-2 text-xs text-white shadow-lg"><Brush className="size-4 text-foreground" />Wallpaper brush active · Click a wall to paint both sides</div> : <div className="pointer-events-none absolute left-4 top-4 rounded-md border border-white/30 bg-slate-900/70 px-3 py-2 text-xs text-white shadow-lg">Orbit, pan, and zoom to preview your room style.</div>}
        {previewMode ? <button type="button" onClick={onExitPreview} className="absolute right-4 top-4 rounded-full bg-slate-900/80 px-4 py-2 text-sm font-medium text-white shadow-lg">Exit preview</button> : null}
        {!previewMode ? <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-[#38393e]/90 px-4 py-3 text-white shadow-xl backdrop-blur">
          <Grid2X2 className="size-4 text-white/70" />
          <span className="text-xs font-medium">{level.name}</span>
          <span className="h-5 w-px bg-white/15" />
          <span className="text-[11px] text-white/60">{walls.length} walls · {doors.length} doors</span>
        </div> : null}
        </>
      }
     viewport={<ExhibitionEditorViewport
          scene={scene}
          sceneContent={sceneContent}
          level={level}
          walls={placementWalls}
          placementOnlyWallIds={placementOnlyWallIds}
          doors={doors}
          windows={windows}
          stairs={stairs}
          roofLoops={roofLoops}
          showCeilings={previewMode}
          roomTemplateId={roomTemplateId}
          style={style}
          readOnly
          showLightMarkers={!previewMode}
          selectedLightId={decorating ? selectedLightId : null}
          onSelectLight={canSelectProps ? (id) => {
            setCategory("Decorations");
            setPlacingLight(false);
            setPlacingDecoration(null);
            setSelectedDecorationId(null);
            setSelectedLightId(id);
          } : undefined}
          onLightTransform={(id, position) => changeLight(id, { position })}
          selectedDecorationId={decorating ? selectedDecorationId : null}
          decorationTransformMode={decorationTransformMode}
          onSelectDecoration={canSelectProps ? (id) => {
            setCategory("Decorations");
            setPlacingLight(false);
            setPlacingDecoration(null);
            setSelectedLightId(null);
            setSelectedDecorationId(id);
          } : undefined}
          onDecorationTransform={(id, position, rotationY) => onDecorationsChange(decorations.map((decoration) => decoration.id === id ? { ...decoration, position, rotationY } : decoration))}
          placementPreview={decorating && placingDecoration && decorations.length < MAX_EXHIBITION_DECORATIONS ? { kind: "decoration", type: placingDecoration } : decorating && placingLight && lights.length < 32 ? { kind: "light" } : undefined}
          groundPlacementEnabled={decorating && Boolean(placingDecoration)}
          onWallPointerDown={placingLight && category === "Decorations" && !previewMode ? addLight : undefined}
          cameraPoseRef={cameraPoseRef}
          onPaintWallpaper={wallpaperBrush && surfaceTarget === "wall" && !previewMode && !(decorating && (placingLight || placingDecoration)) ? (wallId) => onPaintWall(wallId, wallpaperBrush) : undefined}
          selectedWallId={null}
          onSelectWall={() => undefined}
          onGroundPointerDown={() => false}
          onGroundClick={placeDecoration}
          onGroundPointerUp={() => undefined}
          onGroundPointerCancel={() => undefined}
          onBeginWallEndpointDrag={() => undefined}
          onMoveWallEndpoint={() => undefined}
          onEndWallEndpointDrag={() => undefined}
        />}>
        <nav aria-label="Style categories" className="grid grid-cols-3 gap-1 border-b border-border bg-muted p-2">
          {["Environment", "Decorations", "Surfaces"].map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`rounded-md px-1 py-2 text-[10px] leading-tight ${category === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-white/60"}`}>{item}</button>)}
        </nav>
        <div className="p-4 text-foreground">
          {category === "Environment" ? <div className="grid gap-4">
            <div><h2 className="text-base font-semibold text-foreground">Environment</h2><p className="mt-1 text-xs text-muted-foreground">Set the space background and gallery lighting.</p></div>
            <div className="grid grid-cols-2 gap-2">{environmentPresets.map((preset) => <button key={preset.name} type="button" onClick={() => onChange({ environmentColor: preset.color, lightColor: preset.light, ambientLightIntensity: preset.ambient, directionalLightIntensity: preset.key })} className="flex items-center gap-2 rounded-md border border-border bg-background p-2 text-left text-xs text-foreground hover:border-foreground"><span className="size-7 rounded-full border border-border" style={{ backgroundColor: preset.color }} />{preset.name}</button>)}</div>
            <div className="grid gap-4 rounded-lg border border-border bg-background p-3"><ColorField label="Environment color" value={style.environmentColor} onChange={(environmentColor) => onChange({ environmentColor })} /><ColorField label="Light color" value={style.lightColor} onChange={(lightColor) => onChange({ lightColor })} /><IntensityField label="Ambient light" value={style.ambientLightIntensity} max={4} onChange={(ambientLightIntensity) => onChange({ ambientLightIntensity })} /><IntensityField label="Key light" value={style.directionalLightIntensity} max={8} onChange={(directionalLightIntensity) => onChange({ directionalLightIntensity })} /></div>
          </div> : null}


          {category === "Decorations" ? <DecorationsPanel
            lights={lights} levelId={level.id} onLightsChange={onLightsChange}
            placingLight={placingLight} onPlacingLightChange={setPlacingLight}
            selectedLightId={selectedLightId} onSelectedLightChange={setSelectedLightId}
            decorations={decorations} onDecorationsChange={onDecorationsChange}
            placingDecoration={placingDecoration} onPlacingDecorationChange={setPlacingDecoration}
            selectedDecorationId={selectedDecorationId} onSelectedDecorationChange={setSelectedDecorationId}
            decorationTransformMode={decorationTransformMode} onDecorationTransformModeChange={setDecorationTransformMode}
          /> : null}

          {category === "Surfaces" ? <>
            <nav aria-label="Surface tools" className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">{["Material", "Wallpaper", "Tint", "Eraser"].map((item) => <button key={item} type="button" aria-pressed={surfaceTool === item} onClick={() => setSurfaceTool(item)} className={`rounded-md px-1 py-2 text-xs ${surfaceTool === item ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{item}</button>)}</nav>
            <div className="mt-4 grid grid-cols-3 gap-2">{(["wall", "floor", "ceiling"] as const).map((target) => <button key={target} type="button" aria-pressed={surfaceTarget === target} onClick={() => setSurfaceTarget(target)} className={`rounded-md border px-2 py-2 text-xs ${surfaceTarget === target ? "border-foreground bg-muted font-medium text-foreground" : "border-border bg-background text-muted-foreground"}`}>{target[0].toUpperCase() + target.slice(1)}</button>)}</div>
            <div className="mt-4">
              {surfaceTool === "Material" ? <div><p className="text-sm font-medium text-foreground">Choose a material for the {selectedSurface.label.toLowerCase()}</p><div className="mt-3 grid grid-cols-3 gap-2">{materialOptions.map((option) => <button key={option.value} type="button" aria-pressed={(style[selectedSurface.material] ?? "matte") === option.value} aria-label={`Apply ${option.label} material to ${selectedSurface.label.toLowerCase()}`} onClick={() => onChange({ [selectedSurface.material]: option.value })} className={`grid justify-items-center gap-2 rounded-md border bg-background p-3 text-xs text-foreground ${(style[selectedSurface.material] ?? "matte") === option.value ? "border-foreground ring-1 ring-foreground" : "border-border"}`}><span className={`size-10 rounded-full border border-border ${option.value === "matte" ? "bg-[radial-gradient(circle_at_35%_30%,#f8f8f8,#b8b8b8_70%)]" : option.value === "satin" ? "bg-[radial-gradient(circle_at_30%_25%,#ffffff,#9ca3af_45%,#475569)]" : "bg-[radial-gradient(circle_at_30%_25%,#ffffff,#d1d5db_28%,#334155_72%)]"}`} />{option.label}</button>)}</div></div> : null}
              {surfaceTool === "Wallpaper" ? <div><p className="text-sm font-medium text-foreground">{surfaceTarget === "wall" ? "Choose a wallpaper, then click walls to paint both sides" : `Choose a wallpaper to apply to the ${selectedSurface.label.toLowerCase()}`}</p><div className="mt-3 grid grid-cols-4 gap-2">{SURFACE_WALLPAPERS.map((wallpaper) => { const selectedWallpaper = surfaceTarget === "wall" ? wallpaperBrush ?? style[selectedSurface.wallpaper] : style[selectedSurface.wallpaper]; return <button key={wallpaper.id} type="button" aria-label={surfaceTarget === "wall" ? `Select ${wallpaper.name} wallpaper brush` : `Apply ${wallpaper.name} wallpaper to ${selectedSurface.label.toLowerCase()}`} aria-pressed={selectedWallpaper === wallpaper.id} title={wallpaper.name} onClick={() => chooseWallpaper(wallpaper.id)} className={`aspect-square rounded-md border bg-cover bg-center ${selectedWallpaper === wallpaper.id ? "border-foreground ring-2 ring-foreground" : "border-border"}`} style={{ backgroundColor: wallpaper.color, backgroundImage: `url("${surfaceWallpaperTextureSource(wallpaper.id)}")` }} />;})}</div><input ref={wallpaperInputRef} type="file" accept={IMAGE_UPLOAD_ALLOWED_MIME_TYPES.join(",")} className="hidden" onChange={(event) => { void uploadWallpaper(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /><button type="button" disabled={wallpaperBusy} onClick={() => wallpaperInputRef.current?.click()} className="mt-3 grid size-9 place-items-center rounded bg-[#168fe2] text-2xl leading-none text-white disabled:opacity-50" aria-label="Upload wallpaper">{wallpaperBusy ? "…" : "+"}</button>{typeof (wallpaperBrush ?? style[selectedSurface.wallpaper]) === "string" && !SURFACE_WALLPAPERS.some((wallpaper) => wallpaper.id === (wallpaperBrush ?? style[selectedSurface.wallpaper])) ? <p className="mt-2 truncate text-xs text-muted-foreground">Custom wallpaper selected</p> : null}{wallpaperError ? <p role="alert" className="mt-2 text-xs text-destructive-foreground">{wallpaperError}</p> : null}</div> : null}
              {surfaceTool === "Tint" ? <div><p className="text-sm font-medium text-foreground">Choose a tint for a surface</p><div className="mt-3 grid grid-cols-7 gap-2">{tintColors.map((color) => <button key={color} type="button" aria-label={`Apply ${color} tint to ${selectedSurface.label.toLowerCase()}`} title={color} onClick={() => onChange({ [selectedSurface.color]: color })} className={`aspect-square rounded-md border border-border shadow-sm ${style[selectedSurface.color] === color ? "ring-2 ring-foreground ring-offset-1" : ""}`} style={{ backgroundColor: color }} />)}</div><div className="mt-4 rounded-lg border border-border bg-background p-3"><ColorField label={`${selectedSurface.label} tint`} value={style[selectedSurface.color]} onChange={(color) => onChange({ [selectedSurface.color]: color })} /></div></div> : null}
              {surfaceTool === "Eraser" ? <div className="rounded-lg bg-[#7c8795] p-3 text-white"><p className="text-sm">Select what the Eraser clears off a surface</p><div className="mt-3 grid gap-3">{([{ key: "tint", label: "Tint" }, { key: "wallpaper", label: "Wallpaper" }, { key: "material", label: "Material" }] as const).map(({ key, label }) => <label key={key} className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={eraseProperties[key]} onChange={(event) => setEraseProperties((current) => ({ ...current, [key]: event.target.checked }))} className="size-4 accent-sky-500" />{label}</label>)}</div><Button className="mt-4 w-full bg-[#168fe2] text-white hover:bg-[#087bc8]" disabled={!Object.values(eraseProperties).some(Boolean)} onClick={clearSurface}>Clear selected {selectedSurface.label.toLowerCase()}</Button></div> : null}
            </div>
          </> : null}
        </div>
    </ExhibitionEditorStepLayout>
  );
}

function PublishStep({ spawnError, exhibition, artworkCount, onPublished }: { spawnError: string | null; exhibition: Exhibition | null; artworkCount: number; onPublished: (exhibition: Exhibition) => void }) {
  const portalContainer = usePortalContainer();
  const [title, setTitle] = useState(exhibition?.title ?? "");
  const [slug, setSlug] = useState(exhibition?.slug ?? "");
  const [description, setDescription] = useState(exhibition?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.kind === "success" ? 4000 : 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!exhibition) return;
    setTitle(exhibition.title);
    setSlug(exhibition.slug);
    setDescription(exhibition.description ?? "");
  }, [exhibition]);

  if (!exhibition) return null;
  const roomName = getExhibitionRoomName(exhibition.roomTemplateId);

  async function save(patch: Record<string, unknown>, successMessage: string) {
    setBusy(true);
    setToast(null);
    try {
      if ((patch.status === "published" || patch.status === "artists") && spawnError) throw new Error(spawnError);
      const updated = await apiFetch<Exhibition>(`/api/exhibitions/${encodeURIComponent(exhibition!.id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onPublished(updated);
      setToast({ kind: "success", text: successMessage });
    } catch (cause) {
      setToast({ kind: "error", text: cause instanceof Error ? cause.message : "Could not save changes. Please retry." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6 lg:max-w-xl">
      {spawnError ? <p role="alert" className="text-sm text-destructive-foreground">{spawnError} Adjust it in Create Paths → Viewer Start before publishing.</p> : null}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium text-foreground">Publish & Share</h2>
          <p className="mt-1 text-caption text-muted-foreground">{roomName} room · {artworkCount} artwork{artworkCount === 1 ? "" : "s"}</p>
        </div>
        <Badge variant="outline" className="capitalize">{exhibitionStatusLabel(exhibition)}</Badge>
      </div>

      <label className="grid gap-1.5 text-caption font-medium text-foreground">
        Exhibition name
        <Input maxLength={120} value={title} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
      </label>

      <label className="grid gap-1.5 text-caption font-medium text-foreground">
        Public link
        <div className="flex items-center gap-1 text-body-sm text-muted-foreground">
          /exhibitions/
          <Input
            className="h-9"
            value={slug}
            disabled={busy}
            onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, ""))}
          />
        </div>
      </label>

      <label className="grid gap-1.5 text-caption font-medium text-foreground">
        Description
        <textarea
          className="focus-ring min-h-24 w-full rounded-md border border-border bg-surface px-3 py-2 text-body-sm text-foreground"
          maxLength={2000}
          value={description}
          disabled={busy}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={busy || !title.trim() || !slug || (title === exhibition.title && slug === exhibition.slug && description === (exhibition.description ?? ""))}
          onClick={() => void save({ title: title.trim(), slug, description }, "Details saved.")}
        >
          Save details
        </Button>
        {isGroupExhibition(exhibition.type) ? (
          <PublishMenu.Root>
            <PublishMenu.Trigger asChild>
              <Button disabled={busy || !title.trim() || !slug}>{busy ? "Publishing…" : "Publish"}</Button>
            </PublishMenu.Trigger>
            <PublishMenu.Portal container={portalContainer}>
              <PublishMenu.Content side="top" align="end" sideOffset={8} collisionPadding={12} aria-label="Publish audience" className="z-[150] min-w-48 rounded-lg border border-border bg-surface p-1.5 text-foreground shadow-xl">
                {publishOptions(exhibition.type!).map(option => (
                  <PublishMenu.Item key={option.status} disabled={busy || exhibition.status === option.status} onSelect={() => void save({ title: title.trim(), slug, description, status: option.status }, option.message)} className="cursor-pointer rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-muted data-[disabled]:cursor-default data-[disabled]:opacity-50">
                    {option.label}{exhibition.status === option.status ? " ✓" : ""}
                  </PublishMenu.Item>
                ))}
                <PublishMenu.Arrow className="fill-surface" />
              </PublishMenu.Content>
            </PublishMenu.Portal>
          </PublishMenu.Root>
        ) : exhibition.status === "draft" ? (
          <Button disabled={busy || !title.trim() || !slug} onClick={() => void save({ title: title.trim(), slug, description, status: "published" }, "Exhibition published.")}>Publish</Button>
        ) : exhibition.status === "published" ? (
          <>
            <Button variant="outline" disabled={busy} onClick={() => void save({ status: "archived" }, "Exhibition archived.")}>Unpublish</Button>
            <Button asChild variant="outline" size="icon" aria-label="Open public exhibition">
              <Link href={`/exhibitions/${exhibition.slug}`} target="_blank"><ExternalLink className="size-4" /></Link>
            </Button>
          </>
        ) : (
          <Button disabled={busy || !title.trim() || !slug} onClick={() => void save({ title: title.trim(), slug, description, status: "published" }, "Exhibition published.")}>Republish</Button>
        )}
      </div>

      {/* Portalled out of the side panel; into the editor's container when it has one, so full screen still shows it. */}
      {toast ? createPortal(<Toast {...toast} onClose={() => setToast(null)} />, portalContainer ?? document.body) : null}
    </div>
  );
}
