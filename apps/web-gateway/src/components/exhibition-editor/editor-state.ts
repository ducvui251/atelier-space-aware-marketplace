import { getSceneStairPlacementError, MAX_EXHIBITION_LEVELS, type Exhibition, type ExhibitionDoorType, type ExhibitionSceneDecoration, type ExhibitionSceneDocument, type ExhibitionSceneGuidedPath, type ExhibitionSceneGuidedPoint, type ExhibitionSceneImagePlacement, type ExhibitionSceneLight, type ExhibitionSceneLevel, type ExhibitionSceneStairType, type ExhibitionSceneStyle, type ExhibitionSceneWall, type ExhibitionSceneWindowType, type ExhibitionViewerSpawn } from "@atelier/contracts";
import { createExhibitionBoxWalls, EXHIBITION_BOX_DEPTH, EXHIBITION_BOX_WIDTH } from "../spatial/exhibition-box";
import { clampDoorAlong, doorOpening, doorOverlapsExisting } from "../spatial/door-geometry";
import { galleryWindowForType } from "../spatial/gallery-window";
import { resolveSceneStyle } from "../spatial/scene-style";
import { getExhibitionRoomOption, getExhibitionViewerSpawn } from "../exhibitions/exhibition-room-options";

export type EditorTool = "select" | "wall" | "door" | "window" | "stair";
export type Point2D = [number, number];
export type WallEndpoint = "start" | "end";
export interface EditorCameraPose { position: [number, number, number]; target: [number, number, number]; levelId: string; }

export function initialEditorCameraPose(scene: ExhibitionSceneDocument, templateId?: string): EditorCameraPose | null {
  if (!scene.viewerSpawn && !getExhibitionRoomOption(templateId)?.viewerSpawnPosition) return null;
  const spawn = getExhibitionViewerSpawn(scene, templateId);
  const level = scene.levels.find((item) => item.id === scene.activeLevelId);
  if (!spawn || !level || spawn.levelId !== level.id) return null;
  const [x, z] = spawn.position;
  const y = level.elevation + (spawn.cameraHeight ?? 1.6);
  const yaw = spawn.cameraYaw ?? 0;
  const pitch = spawn.cameraPitch ?? 0;
  return {
    levelId: level.id, position: [x, y, z],
    target: [x - 4 * Math.sin(yaw) * Math.cos(pitch), y + 4 * Math.sin(pitch), z - 4 * Math.cos(yaw) * Math.cos(pitch)],
  };
}

export const EDITOR_WORKSPACE_SIZE = 50;
export const EDITOR_WORKSPACE_HALF_SIZE = EDITOR_WORKSPACE_SIZE / 2;

export interface EditorState {
  scene: ExhibitionSceneDocument;
  tool: EditorTool;
  selectedWallId: string | null;
  pendingWallStart: Point2D | null;
  past: ExhibitionSceneDocument[];
  future: ExhibitionSceneDocument[];
  dragStartScene: ExhibitionSceneDocument | null;
  structureError?: string | null;
}

export type EditorAction =
  | { type: "load"; scene: ExhibitionSceneDocument }
  | { type: "set-tool"; tool: EditorTool }
  | { type: "set-active-level"; levelId: string }
  | { type: "add-level" }
  | { type: "remove-active-level" }
  | { type: "add-walls"; walls: ExhibitionSceneWall[] }
  | { type: "begin-wall-draw"; point: Point2D }
  | { type: "finish-wall-draw"; point: Point2D }
  | { type: "place-wall-point"; point: Point2D }
  | { type: "place-door"; wallId: string; along: number; doorType: ExhibitionDoorType }
  | { type: "place-window"; wallId: string; along: number; windowType: ExhibitionSceneWindowType }
  | { type: "place-stair"; point: Point2D; stairType: ExhibitionSceneStairType }
  | { type: "delete-door"; doorId: string }
  | { type: "delete-window"; windowId: string }
  | { type: "delete-stair"; stairId: string }
  | { type: "cancel-wall" }
  | { type: "select-wall"; wallId: string | null }
  | { type: "set-viewer-spawn"; spawn: ExhibitionViewerSpawn | undefined }
  | { type: "move-opening"; kind: "door" | "window"; id: string; along: number; doorType?: ExhibitionDoorType; windowType?: ExhibitionSceneWindowType }
  | { type: "transform-stair"; id: string; position: Point2D; rotationY: number; stairType?: ExhibitionSceneStairType; toLevelId?: string | null }
  | { type: "update-wall"; wallId: string; patch: Partial<ExhibitionSceneWall> }
  | { type: "update-style"; patch: Partial<ExhibitionSceneStyle> }
  | { type: "set-builtin-artworks"; enabled: boolean }
  | { type: "update-image-placements"; imagePlacements: ExhibitionSceneImagePlacement[] }
  | { type: "update-lights"; lights: ExhibitionSceneLight[] }
  | { type: "update-decorations"; decorations: ExhibitionSceneDecoration[] }
  | { type: "add-guided-path"; path: ExhibitionSceneGuidedPath }
  | { type: "update-guided-path"; pathId: string; patch: Partial<Pick<ExhibitionSceneGuidedPath, "title" | "visible">> }
  | { type: "delete-guided-path"; pathId: string }
  | { type: "add-guided-point"; pathId: string; point: ExhibitionSceneGuidedPoint }
  | { type: "update-guided-point"; pathId: string; pointId: string; patch: Partial<ExhibitionSceneGuidedPoint> }
  | { type: "delete-guided-point"; pathId: string; pointId: string }
  | { type: "place-guided-point"; pathId: string; pointId: string; position: Point2D }
  | { type: "begin-transform" }
  | { type: "begin-wall-drag"; wallId: string }
  | { type: "preview-wall-endpoint"; wallId: string; endpoint: WallEndpoint; point: Point2D }
  | { type: "end-wall-drag" }
  | { type: "delete-selected" }
  | { type: "undo" }
  | { type: "redo" };

const DEFAULT_FLOOR = { width: EDITOR_WORKSPACE_SIZE, depth: EDITOR_WORKSPACE_SIZE };
const DEFAULT_WALL_HEIGHT = 4;
const DEFAULT_WALL_THICKNESS = 0.15;
const LEVEL_GAP = 0.2;
const MIN_WALL_LENGTH = 0.5;
const HISTORY_LIMIT = 50;

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Whether removing the level would lose something the artist put there, so it needs confirming. */
export function levelHasContent(scene: ExhibitionSceneDocument, levelId: string): boolean {
  const onLevel = (item: { levelId: string }) => item.levelId === levelId;
  return [scene.walls, scene.stairs, scene.guidedPaths, scene.decorations, scene.lights].some((items) => items?.some(onLevel));
}

export function createDefaultScene(): ExhibitionSceneDocument {
  return {
    version: 1,
    activeLevelId: "ground-level",
    levels: [{ id: "ground-level", name: "Ground level", elevation: 0, floor: DEFAULT_FLOOR }],
    walls: [],
  };
}

/**
 * Adapts the legacy fixed four-wall exhibition room into the exhibition scene model.
 * Existing custom wall segments remain authoritative when present.
 */
export function createSceneFromExhibition(exhibition: Pick<Exhibition, "roomWidth" | "roomDepth" | "wallSegments">): ExhibitionSceneDocument {
  const width = exhibition.roomWidth ?? EXHIBITION_BOX_WIDTH;
  const depth = exhibition.roomDepth ?? EXHIBITION_BOX_DEPTH;
  const legacyWalls = exhibition.wallSegments ?? createExhibitionBoxWalls(width, depth);

  return {
    version: 1,
    activeLevelId: "ground-level",
    levels: [{ id: "ground-level", name: "Ground level", elevation: 0, floor: { width, depth } }],
    walls: legacyWalls.map((wall) => ({ ...wall, levelId: "ground-level" })),
  };
}

function withHistory(state: EditorState, scene: ExhibitionSceneDocument): EditorState {
  return {
    ...state,
    scene,
    past: [...state.past, state.scene].slice(-HISTORY_LIMIT),
    future: [],
    pendingWallStart: null,
    dragStartScene: null,
  };
}

function activeLevel(state: EditorState) {
  return state.scene.levels.find((level) => level.id === state.scene.activeLevelId) ?? state.scene.levels[0];
}

function stackLevels(scene: ExhibitionSceneDocument): ExhibitionSceneDocument {
  const levels: ExhibitionSceneDocument["levels"] = [];
  scene.levels.forEach((level, index) => {
    if (index === 0) {
      levels.push(level);
      return;
    }
    const previous = scene.levels[index - 1]!;
    const tallestWall = scene.walls.reduce(
      (height, wall) => wall.levelId === previous.id ? Math.max(height, wall.height) : height,
      0,
    );
    levels.push({
      ...level,
      name: `Level ${index}`,
      elevation: levels[index - 1]!.elevation + Math.max(DEFAULT_WALL_HEIGHT, tallestWall) + LEVEL_GAP,
    });
  });
  return { ...scene, levels };
}

function distanceBetween(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function snapPoint(point: Point2D, gridSize = 0.5): Point2D {
  return [Math.round(point[0] / gridSize) * gridSize, Math.round(point[1] / gridSize) * gridSize];
}

export function clampPointToWorkspace(point: Point2D): Point2D {
  return [
    Math.min(EDITOR_WORKSPACE_HALF_SIZE, Math.max(-EDITOR_WORKSPACE_HALF_SIZE, point[0])),
    Math.min(EDITOR_WORKSPACE_HALF_SIZE, Math.max(-EDITOR_WORKSPACE_HALF_SIZE, point[1])),
  ];
}

function clampWallPatch(patch: Partial<ExhibitionSceneWall>): Partial<ExhibitionSceneWall> {
  return {
    ...patch,
    ...(patch.start ? { start: clampPointToWorkspace(patch.start) } : {}),
    ...(patch.end ? { end: clampPointToWorkspace(patch.end) } : {}),
  };
}

function clampSceneToWorkspace(scene: ExhibitionSceneDocument): ExhibitionSceneDocument {
  const usedWallIds = new Set<string>();
  return {
    ...scene,
    walls: scene.walls.map((wall, index) => {
      const baseId = wall.id.trim() || `wall-${index + 1}`;
      let id = baseId;
      let suffix = 2;
      while (usedWallIds.has(id)) id = `${baseId}-${suffix++}`;
      usedWallIds.add(id);
      return {
        ...wall,
        id,
        start: clampPointToWorkspace(wall.start),
        end: clampPointToWorkspace(wall.end),
      };
    }),
  };
}

export function createInitialEditorState(scene = createDefaultScene()): EditorState {
  const normalizedScene = clampSceneToWorkspace(scene);
  return {
    scene: normalizedScene,
    tool: "select",
    selectedWallId: null,
    pendingWallStart: null,
    past: [],
    future: [],
    dragStartScene: null,
  };
}

export function doorPlacement(scene: ExhibitionSceneDocument, wall: ExhibitionSceneWall, pointerAlong: number, type: ExhibitionDoorType, id: string) {
  const along = clampDoorAlong(wall, pointerAlong, type);
  const doors = scene.doors ?? [];
  if (along === null || doorOverlapsExisting(wall, along, type, doors)) return null;
  const door = { id, levelId: wall.levelId, wallId: wall.id, type, along };
  const doorBounds = doorOpening(wall, door);
  const overlapsWindow = (scene.windows ?? []).some((window) => {
    if (window.wallId !== wall.id) return false;
    const opening = galleryWindowForType(wall, window.type, window.along);
    return Boolean(opening && opening.bottom < doorBounds.height && opening.bottom + opening.height > 0 && opening.along - opening.width / 2 < doorBounds.end && opening.along + opening.width / 2 > doorBounds.start);
  });
  if (overlapsWindow) return null;
  return door;
}

export function windowPlacement(scene: ExhibitionSceneDocument, wall: ExhibitionSceneWall, pointerAlong: number, type: ExhibitionSceneWindowType, id: string) {
  const opening = galleryWindowForType(wall, type, pointerAlong);
  if (!opening) return null;
  const windows = scene.windows ?? [];
  const doors = scene.doors ?? [];
  const overlapsWindow = windows.some((existing) => {
    if (existing.wallId !== wall.id) return false;
    const other = galleryWindowForType(wall, existing.type, existing.along);
    return Boolean(other && opening.along - opening.width / 2 < other.along + other.width / 2 && opening.along + opening.width / 2 > other.along - other.width / 2 && opening.bottom < other.bottom + other.height && opening.bottom + opening.height > other.bottom);
  });
  const overlapsDoor = doors.some((door) => {
    if (door.wallId !== wall.id) return false;
    const doorBounds = doorOpening(wall, door);
    return opening.bottom < doorBounds.height && opening.along - opening.width / 2 < doorBounds.end && opening.along + opening.width / 2 > doorBounds.start;
  });
  if (overlapsWindow || overlapsDoor) return null;
  return { id, levelId: wall.levelId, wallId: wall.id, type, along: opening.along };
}

export function stairPlacement(scene: ExhibitionSceneDocument, level: ExhibitionSceneLevel, point: Point2D, type: ExhibitionSceneStairType, id: string) {
  const limitX = Math.max(0, level.floor.width / 2 - 2.2);
  const limitZ = Math.max(0, level.floor.depth / 2 - 2.2);
  const position: Point2D = [Math.min(limitX, Math.max(-limitX, point[0])), Math.min(limitZ, Math.max(-limitZ, point[1]))];
  const destination = scene.levels.filter((item) => item.elevation > level.elevation).sort((a, b) => a.elevation - b.elevation)[0];
  return { id, levelId: level.id, ...(destination ? { toLevelId: destination.id } : {}), type, position };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const next = reduceEditorState(state, action);
  if (next.scene === state.scene || action.type === "load" || action.type === "undo" || action.type === "redo") return next;
  if (next.scene.stairs !== state.scene.stairs || next.scene.walls !== state.scene.walls || next.scene.levels !== state.scene.levels || next.scene.viewerSpawn !== state.scene.viewerSpawn) {
    const error = getSceneStairPlacementError(next.scene, state.scene);
    if (error) return { ...state, structureError: error };
  }
  return { ...next, structureError: null };
}

function reduceEditorState(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "load":
      return createInitialEditorState(action.scene);
    case "set-tool":
      return { ...state, tool: action.tool, pendingWallStart: null, dragStartScene: null };
    case "set-active-level":
      return { ...state, scene: { ...state.scene, activeLevelId: action.levelId }, selectedWallId: null, pendingWallStart: null, dragStartScene: null };
    case "add-level": {
      if (state.scene.levels.length >= MAX_EXHIBITION_LEVELS) return state;
      const nextLevel = {
        id: createId("level"),
        name: `Level ${state.scene.levels.length}`,
        elevation: 0,
        floor: DEFAULT_FLOOR,
      };
      return {
        ...withHistory(state, stackLevels({
          ...state.scene,
          activeLevelId: nextLevel.id,
          levels: [...state.scene.levels, nextLevel],
        })),
        selectedWallId: null,
      };
    }
    case "remove-active-level": {
      const index = state.scene.levels.findIndex((level) => level.id === state.scene.activeLevelId);
      if (index <= 0) return state;
      const removedLevel = state.scene.levels[index]!;
      const levels = state.scene.levels.filter((level) => level.id !== removedLevel.id);
      const removedWallIds = new Set(state.scene.walls.filter((wall) => wall.levelId === removedLevel.id).map((wall) => wall.id));
      const scene = stackLevels({
        ...state.scene,
        activeLevelId: levels[index - 1]!.id,
        levels,
        walls: state.scene.walls.filter((wall) => wall.levelId !== removedLevel.id),
        doors: state.scene.doors?.filter((door) => door.levelId !== removedLevel.id && !removedWallIds.has(door.wallId)),
        windows: state.scene.windows?.filter((window) => window.levelId !== removedLevel.id && !removedWallIds.has(window.wallId)),
        stairs: state.scene.stairs?.filter((stair) => stair.levelId !== removedLevel.id && stair.toLevelId !== removedLevel.id),
        imagePlacements: state.scene.imagePlacements?.filter((placement) => !removedWallIds.has(placement.wallId)),
        lights: state.scene.lights?.filter((light) => light.levelId !== removedLevel.id),
        decorations: state.scene.decorations?.filter((decoration) => decoration.levelId !== removedLevel.id),
        guidedPaths: state.scene.guidedPaths?.filter((path) => path.levelId !== removedLevel.id),
        viewerSpawn: state.scene.viewerSpawn?.levelId === removedLevel.id ? undefined : state.scene.viewerSpawn,
      });
      return { ...withHistory(state, scene), selectedWallId: null };
    }
    case "add-walls":
      return {
        ...withHistory(state, stackLevels({ ...state.scene, walls: [...state.scene.walls, ...action.walls] })),
        selectedWallId: null,
      };
    case "begin-wall-draw":
      return { ...state, pendingWallStart: clampPointToWorkspace(action.point), selectedWallId: null };
    case "finish-wall-draw": {
      const start = state.pendingWallStart;
      const end = clampPointToWorkspace(action.point);
      if (!start || distanceBetween(start, end) < MIN_WALL_LENGTH) return { ...state, pendingWallStart: null };
      const level = activeLevel(state);
      const wall: ExhibitionSceneWall = {
        id: createId("wall"),
        levelId: level.id,
        start,
        end,
        height: DEFAULT_WALL_HEIGHT,
        thickness: DEFAULT_WALL_THICKNESS,
      };
      return { ...withHistory(state, stackLevels({ ...state.scene, walls: [...state.scene.walls, wall] })), selectedWallId: wall.id };
    }
    case "place-wall-point": {
      const point = clampPointToWorkspace(action.point);
      if (!state.pendingWallStart) return { ...state, pendingWallStart: point };
      if (distanceBetween(state.pendingWallStart, point) < MIN_WALL_LENGTH) return state;
      const level = activeLevel(state);
      const wall: ExhibitionSceneWall = {
        id: createId("wall"),
        levelId: level.id,
        start: state.pendingWallStart,
        end: point,
        height: DEFAULT_WALL_HEIGHT,
        thickness: DEFAULT_WALL_THICKNESS,
      };
      return { ...withHistory(state, stackLevels({ ...state.scene, walls: [...state.scene.walls, wall] })), selectedWallId: wall.id };
    }
    case "place-door": {
      const wall = state.scene.walls.find((candidate) => candidate.id === action.wallId);
      const door = wall && doorPlacement(state.scene, wall, action.along, action.doorType, createId("door"));
      if (!door) return state;
      return withHistory(state, { ...state.scene, doors: [...(state.scene.doors ?? []), door] });
    }
    case "place-window": {
      const wall = state.scene.walls.find((candidate) => candidate.id === action.wallId);
      const window = wall && windowPlacement(state.scene, wall, action.along, action.windowType, createId("window"));
      if (!window) return state;
      return withHistory(state, { ...state.scene, windows: [...(state.scene.windows ?? []), window] });
    }
    case "place-stair": {
      const stair = stairPlacement(state.scene, activeLevel(state), action.point, action.stairType, createId("stair"));
      return withHistory(state, { ...state.scene, stairs: [...(state.scene.stairs ?? []), stair] });
    }
    case "delete-door":
      return withHistory(state, { ...state.scene, doors: (state.scene.doors ?? []).filter((door) => door.id !== action.doorId) });
    case "delete-window":
      return withHistory(state, { ...state.scene, windows: (state.scene.windows ?? []).filter((window) => window.id !== action.windowId) });
    case "delete-stair":
      return withHistory(state, { ...state.scene, stairs: (state.scene.stairs ?? []).filter((stair) => stair.id !== action.stairId) });
    case "cancel-wall":
      return { ...state, pendingWallStart: null };
    case "select-wall":
      return { ...state, selectedWallId: action.wallId, pendingWallStart: null };
    case "transform-stair": {
      if (!Number.isFinite(action.rotationY) || !action.position.every(Number.isFinite)) return state;
      const scene = { ...state.scene, stairs: (state.scene.stairs ?? []).map((stair) => stair.id === action.id ? { ...stair, type: action.stairType ?? stair.type, toLevelId: action.toLevelId === null ? undefined : action.toLevelId ?? stair.toLevelId, position: clampPointToWorkspace(action.position), rotationY: action.rotationY } : stair) };
      return state.dragStartScene ? { ...state, scene } : withHistory(state, scene);
    }
    case "set-viewer-spawn":
      return withHistory(state, { ...state.scene, viewerSpawn: action.spawn });
    case "move-opening": {
      if (!Number.isFinite(action.along)) return state;
      const doors = state.scene.doors ?? [];
      const windows = state.scene.windows ?? [];
      const opening = (action.kind === "door" ? doors : windows).find((item) => item.id === action.id);
      const wall = state.scene.walls.find((wall) => wall.id === opening?.wallId);
      if (!opening || !wall) return state;
      const existingDoor = doors.find((item) => item.id === action.id);
      const door = action.kind === "door" && existingDoor ? { ...existingDoor, type: action.doorType ?? existingDoor.type } : undefined;
      const existingWindow = windows.find((item) => item.id === action.id);
      const window = action.kind === "window" && existingWindow ? { ...existingWindow, type: action.windowType ?? existingWindow.type } : undefined;
      const along = door ? clampDoorAlong(wall, action.along, door.type) : galleryWindowForType(wall, window!.type, action.along)?.along;
      if (along == null) return state;
      const boundsForWindow = (item: NonNullable<typeof window>) => {
        const geometry = galleryWindowForType(wall, item.type, item.along);
        return geometry ? { start: geometry.along - geometry.width / 2, end: geometry.along + geometry.width / 2, bottom: geometry.bottom, top: geometry.bottom + geometry.height } : null;
      };
      const boundsForDoor = (item: NonNullable<typeof door>) => {
        const bounds = doorOpening(wall, item);
        return { start: bounds.start, end: bounds.end, bottom: 0, top: bounds.height };
      };
      const bounds = door ? boundsForDoor({ ...door, along }) : boundsForWindow({ ...window!, along });
      if (!bounds) return state;
      const others = [
        ...doors.filter((item) => item.wallId === wall.id && item.id !== action.id).map(boundsForDoor),
        ...windows.filter((item) => item.wallId === wall.id && item.id !== action.id).map(boundsForWindow),
      ];
      if (others.some((other) => other && bounds.start < other.end && bounds.end > other.start && bounds.bottom < other.top && bounds.top > other.bottom)) return state;
      const scene = { ...state.scene,
        doors: doors.map((item) => action.kind === "door" && item.id === action.id ? { ...item, type: door!.type, along } : item),
        windows: windows.map((item) => action.kind === "window" && item.id === action.id ? { ...item, type: window!.type, along } : item),
      };
      return state.dragStartScene ? { ...state, scene } : withHistory(state, scene);
    }
    case "update-wall": {
      if ([...(action.patch.start ?? []), ...(action.patch.end ?? [])].some((value) => !Number.isFinite(value))) return state;
      const patch = clampWallPatch(action.patch);
      const walls = state.scene.walls.map((wall) => wall.id === action.wallId ? { ...wall, ...patch } : wall);
      const updatedWall = walls.find((wall) => wall.id === action.wallId);
      if (updatedWall && distanceBetween(updatedWall.start, updatedWall.end) < MIN_WALL_LENGTH) return state;
      const scene = stackLevels({ ...state.scene, walls });
      return state.dragStartScene ? { ...state, scene } : withHistory(state, scene);
    }
    case "update-style":
      return withHistory(state, { ...state.scene, style: { ...resolveSceneStyle(state.scene.style), ...action.patch } });
    case "update-image-placements":
      return withHistory(state, { ...state.scene, imagePlacements: action.imagePlacements });
    case "update-lights":
      return withHistory(state, { ...state.scene, lights: action.lights });
    case "update-decorations":
      return withHistory(state, { ...state.scene, decorations: action.decorations });
    case "set-builtin-artworks":
      return withHistory(state, { ...state.scene, builtinArtworks: action.enabled });
    case "add-guided-path":
      return withHistory(state, { ...state.scene, guidedPaths: [...(state.scene.guidedPaths ?? []), action.path] });
    case "update-guided-path":
      return withHistory(state, {
        ...state.scene,
        guidedPaths: (state.scene.guidedPaths ?? []).map((path) => path.id === action.pathId ? { ...path, ...action.patch } : path),
      });
    case "delete-guided-path":
      return withHistory(state, { ...state.scene, guidedPaths: (state.scene.guidedPaths ?? []).filter((path) => path.id !== action.pathId) });
    case "add-guided-point":
      return withHistory(state, {
        ...state.scene,
        guidedPaths: (state.scene.guidedPaths ?? []).map((path) => path.id === action.pathId ? { ...path, points: [...path.points, action.point] } : path),
      });
    case "update-guided-point":
      return withHistory(state, {
        ...state.scene,
        guidedPaths: (state.scene.guidedPaths ?? []).map((path) => {
          if (path.id !== action.pathId) return path;
          const points = path.points.map((point) => point.id === action.pointId ? { ...point, ...action.patch } : point);
          return { ...path, points: points.sort((a, b) => a.order - b.order).map((point, index) => ({ ...point, order: index + 1 })) };
        }),
      });
    case "delete-guided-point":
      return withHistory(state, {
        ...state.scene,
        guidedPaths: (state.scene.guidedPaths ?? []).map((path) => path.id === action.pathId ? {
          ...path,
          points: path.points.filter((point) => point.id !== action.pointId).map((point, index) => ({ ...point, order: index + 1 })),
        } : path),
      });
    case "place-guided-point":
      return withHistory(state, {
        ...state.scene,
        guidedPaths: (state.scene.guidedPaths ?? []).map((path) => path.id === action.pathId ? {
          ...path,
          points: path.points.map((point) => point.id === action.pointId ? { ...point, position: clampPointToWorkspace(action.position) } : point),
        } : path),
      });
    case "begin-transform":
      return { ...state, dragStartScene: state.scene };
    case "begin-wall-drag":
      return { ...state, selectedWallId: action.wallId, dragStartScene: state.scene };
    case "preview-wall-endpoint": {
      if (!state.dragStartScene) return state;
      const point = clampPointToWorkspace(action.point);
      const walls = state.scene.walls.map((wall) => {
        if (wall.id !== action.wallId) return wall;
        const otherPoint = action.endpoint === "start" ? wall.end : wall.start;
        if (distanceBetween(point, otherPoint) < MIN_WALL_LENGTH) return wall;
        return { ...wall, [action.endpoint]: point };
      });
      return { ...state, scene: { ...state.scene, walls } };
    }
    case "end-wall-drag": {
      if (!state.dragStartScene) return state;
      const changed = JSON.stringify(state.dragStartScene) !== JSON.stringify(state.scene);
      return {
        ...state,
        past: changed ? [...state.past, state.dragStartScene].slice(-HISTORY_LIMIT) : state.past,
        future: changed ? [] : state.future,
        dragStartScene: null,
      };
    }
    case "delete-selected": {
      if (!state.selectedWallId) return state;
      return {
        ...withHistory(state, stackLevels({
          ...state.scene,
          walls: state.scene.walls.filter((wall) => wall.id !== state.selectedWallId),
          doors: state.scene.doors?.filter((door) => door.wallId !== state.selectedWallId),
          windows: state.scene.windows?.filter((window) => window.wallId !== state.selectedWallId),
        })),
        selectedWallId: null,
      };
    }
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return { ...state, scene: previous, past: state.past.slice(0, -1), future: [state.scene, ...state.future], selectedWallId: null, pendingWallStart: null, dragStartScene: null };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { ...state, scene: next, past: [...state.past, state.scene].slice(-HISTORY_LIMIT), future: state.future.slice(1), selectedWallId: null, pendingWallStart: null, dragStartScene: null };
    }
    default:
      return state;
  }
}
