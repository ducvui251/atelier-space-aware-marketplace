import { describe, expect, it } from "vitest";
import { Euler, Quaternion, Vector3 } from "three";
import { DEFAULT_GUIDED_CAMERA_HEIGHT, ExhibitionSceneDocumentSchema } from "@atelier/contracts";
import { clampPointToWorkspace, createDefaultScene, createInitialEditorState, createSceneFromExhibition, editorReducer, snapPoint } from "./editor-state";

describe("Exhibition Editor state", () => {
  it("saves the viewer start independently from paths and supports undo", () => {
    let state = createInitialEditorState();
    const spawn = { levelId: state.scene.activeLevelId, position: [12, -8] as [number, number], cameraYaw: 1 };
    state = editorReducer(state, { type: "set-viewer-spawn", spawn });
    expect(ExhibitionSceneDocumentSchema.parse(state.scene).viewerSpawn).toEqual(spawn);
    expect(state.scene.guidedPaths).toBeUndefined();
    expect(editorReducer(state, { type: "undo" }).scene.viewerSpawn).toBeUndefined();
    state = editorReducer(state, { type: "add-level" });
    state = editorReducer(state, { type: "set-viewer-spawn", spawn: { ...spawn, levelId: state.scene.activeLevelId } });
    state = editorReducer(state, { type: "remove-active-level" });
    expect(state.scene.viewerSpawn).toBeUndefined();
  });

  it("moves openings safely and preserves stair transforms through saving and undo", () => {
    let state = createInitialEditorState();
    const levelId = state.scene.activeLevelId;
    state = { ...state, scene: { ...state.scene,
      walls: [{ id: "wall", levelId, start: [-5, 0], end: [5, 0], height: 4, thickness: 0.15 }],
      doors: [{ id: "door", levelId, wallId: "wall", type: "single", along: 2 }],
      windows: [{ id: "window", levelId, wallId: "wall", type: "center", along: 7 }],
      stairs: [{ id: "stair", levelId, type: "straight", position: [0, 0] }],
    } };
    state = editorReducer(state, { type: "move-opening", kind: "door", id: "door", along: 3 });
    expect(state.scene.doors![0].along).toBe(3);
    expect(editorReducer(state, { type: "move-opening", kind: "window", id: "window", along: 3 })).toBe(state);
    state = editorReducer(state, { type: "move-opening", kind: "window", id: "window", along: 9 });
    expect(state.scene.windows![0].along).toBe(9);
    expect(editorReducer(state, { type: "move-opening", kind: "door", id: "door", along: NaN })).toBe(state);
    state = editorReducer(state, { type: "transform-stair", id: "stair", position: [30, -30], rotationY: Math.PI / 2 });
    const saved = ExhibitionSceneDocumentSchema.parse(state.scene);
    expect(saved.stairs![0]).toMatchObject({ position: [25, -25], rotationY: Math.PI / 2 });
    expect(editorReducer(state, { type: "undo" }).scene.stairs![0]).toMatchObject({ position: [0, 0] });
  });

  it("keeps an explicitly empty room free of default walls", () => {
    expect(createSceneFromExhibition({ wallSegments: [] }).walls).toEqual([]);
    expect(createDefaultScene().walls).toEqual([]);
  });

  it("loads the legacy four-wall box when an exhibition has no scene document", () => {
    const scene = createSceneFromExhibition({});

    expect(scene.levels[0]?.floor).toEqual({ width: 10, depth: 10 });
    expect(scene.walls.map((wall) => wall.id)).toEqual(["front", "back", "left", "right"]);
    expect(scene.walls.every((wall) => wall.levelId === "ground-level")).toBe(true);
  });

  it("preserves legacy custom wall segments when adapting an exhibition", () => {
    const scene = createSceneFromExhibition({
      roomWidth: 8,
      roomDepth: 6,
      wallSegments: [{ id: "custom", start: [-1, 0], end: [1, 0], height: 3.2, thickness: 0.15 }],
    });

    expect(scene.levels[0]?.floor).toEqual({ width: 8, depth: 6 });
    expect(scene.walls).toEqual([{ id: "custom", start: [-1, 0], end: [1, 0], height: 3.2, thickness: 0.15, levelId: "ground-level" }]);
  });

  it("creates a snapped wall from a drag and supports undo/redo", () => {
    let state = createInitialEditorState();
    state = editorReducer(state, { type: "begin-wall-draw", point: snapPoint([0.2, 0.2]) });
    state = editorReducer(state, { type: "finish-wall-draw", point: snapPoint([4.1, 0.2]) });

    expect(state.scene.walls).toHaveLength(1);
    expect(state.scene.walls[0]?.start).toEqual([0, 0]);
    expect(state.scene.walls[0]?.end).toEqual([4, 0]);

    state = editorReducer(state, { type: "undo" });
    expect(state.scene.walls).toHaveLength(0);
    state = editorReducer(state, { type: "redo" });
    expect(state.scene.walls).toHaveLength(1);
  });

  it("does not create a wall for a click without a drag", () => {
    let state = createInitialEditorState();
    state = editorReducer(state, { type: "begin-wall-draw", point: [0, 0] });
    state = editorReducer(state, { type: "finish-wall-draw", point: [0, 0] });

    expect(state.scene.walls).toHaveLength(0);
    expect(state.pendingWallStart).toBeNull();
  });

  it("stores style changes in the scene and supports undo", () => {
    let state = createInitialEditorState();
    state = editorReducer(state, { type: "update-style", patch: { wallColor: "#123456", wallMaterial: "polished" } });

    expect(state.scene.style).toMatchObject({ wallColor: "#123456", wallMaterial: "polished" });
    state = editorReducer(state, { type: "undo" });
    expect(state.scene.style).toBeUndefined();
  });

  it("moves an endpoint as one undoable drag operation", () => {
    let state = createInitialEditorState({
      ...createDefaultScene(),
      walls: [{ id: "wall-1", levelId: "ground-level", start: [0, 0], end: [4, 0], height: 4, thickness: 0.15 }],
    });

    state = editorReducer(state, { type: "begin-wall-drag", wallId: "wall-1" });
    state = editorReducer(state, { type: "preview-wall-endpoint", wallId: "wall-1", endpoint: "end", point: [2, 2] });
    state = editorReducer(state, { type: "preview-wall-endpoint", wallId: "wall-1", endpoint: "end", point: [3, 3] });
    state = editorReducer(state, { type: "end-wall-drag" });

    expect(state.scene.walls[0]?.end).toEqual([3, 3]);
    state = editorReducer(state, { type: "undo" });
    expect(state.scene.walls[0]?.end).toEqual([4, 0]);
    state = editorReducer(state, { type: "redo" });
    expect(state.scene.walls[0]?.end).toEqual([3, 3]);
  });

  it("keeps an endpoint above the minimum wall length", () => {
    let state = createInitialEditorState({
      ...createDefaultScene(),
      walls: [{ id: "wall-1", levelId: "ground-level", start: [0, 0], end: [4, 0], height: 4, thickness: 0.15 }],
    });
    state = editorReducer(state, { type: "begin-wall-drag", wallId: "wall-1" });
    state = editorReducer(state, { type: "preview-wall-endpoint", wallId: "wall-1", endpoint: "end", point: [0.1, 0.1] });

    expect(state.scene.walls[0]?.end).toEqual([4, 0]);
  });

  it("clamps new walls and endpoint edits to the 50m workspace boundary", () => {
    expect(clampPointToWorkspace([30, -40])).toEqual([25, -25]);

    let state = createInitialEditorState();
    state = editorReducer(state, { type: "place-wall-point", point: [30, 0] });
    state = editorReducer(state, { type: "place-wall-point", point: [0, 30] });

    expect(state.scene.walls[0]?.start).toEqual([25, 0]);
    expect(state.scene.walls[0]?.end).toEqual([0, 25]);

    state = editorReducer(state, { type: "begin-wall-drag", wallId: state.scene.walls[0]!.id });
    state = editorReducer(state, { type: "preview-wall-endpoint", wallId: state.scene.walls[0]!.id, endpoint: "end", point: [-40, 40] });

    expect(state.scene.walls[0]?.end).toEqual([-25, 25]);
  });

  it("normalizes loaded wall endpoints into the workspace", () => {
    const state = createInitialEditorState({
      ...createDefaultScene(),
      walls: [{ id: "wall-1", levelId: "ground-level", start: [-40, 0], end: [40, 0], height: 4, thickness: 0.15 }],
    });

    expect(state.scene.walls[0]?.start).toEqual([-25, 0]);
    expect(state.scene.walls[0]?.end).toEqual([25, 0]);
  });

  it("makes duplicate wall ids unique so selection maps to one mesh", () => {
    const state = createInitialEditorState({
      ...createDefaultScene(),
      walls: [
        { id: "wall", levelId: "ground-level", start: [0, 0], end: [4, 0], height: 4, thickness: 0.15 },
        { id: "wall", levelId: "ground-level", start: [0, 2], end: [4, 2], height: 4, thickness: 0.15 },
      ],
    });

    expect(state.scene.walls.map((wall) => wall.id)).toEqual(["wall", "wall-2"]);
  });

  it("rejects numeric edits that collapse a wall", () => {
    const state = createInitialEditorState({
      ...createDefaultScene(),
      walls: [{ id: "wall-1", levelId: "ground-level", start: [0, 0], end: [4, 0], height: 4, thickness: 0.15 }],
    });

    const next = editorReducer(state, { type: "update-wall", wallId: "wall-1", patch: { end: [0, 0] } });
    expect(next).toBe(state);
  });
});

it("round-trips guided camera height and restores one committed drag with undo/redo", () => {
  const scene = createDefaultScene();
  scene.levels[0].elevation = 4;
  scene.guidedPaths = [{ id: "path", title: "Path", levelId: scene.activeLevelId, visible: true, points: [
    { id: "point", title: "Point", order: 1, visitDurationSeconds: 5, position: [1, 2], cameraYaw: 0.5, cameraPitch: 0.2 },
    { id: "other", title: "Other", order: 2, visitDurationSeconds: 5, position: [3, 4], cameraHeight: 0.8 },
  ] }];
  let state = createInitialEditorState(scene);
  const point = () => state.scene.guidedPaths![0].points[0];
  expect(point().cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT).toBe(1.6);
  // Live drag previews stay outside the reducer; only release updates the scene.
  state = editorReducer(state, { type: "update-guided-point", pathId: "path", pointId: "point", patch: { cameraHeight: 3.25, position: [2, 3] } });
  expect(state.past).toHaveLength(1);
  const reloaded = ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(state.scene)));
  expect(reloaded.guidedPaths![0].points[0]).toMatchObject({ cameraHeight: 3.25, position: [2, 3], cameraYaw: 0.5, cameraPitch: 0.2 });
  expect(reloaded.levels[0].elevation).toBe(4);
  state = editorReducer(state, { type: "undo" });
  expect(point().cameraHeight ?? DEFAULT_GUIDED_CAMERA_HEIGHT).toBe(1.6);
  expect(point().position).toEqual([1, 2]);
  state = editorReducer(state, { type: "redo" });
  expect(point().position).toEqual([2, 3]);
  expect(point().cameraHeight).toBe(3.25);
  state = editorReducer(state, { type: "place-guided-point", pathId: "path", pointId: "point", position: [5, 6] });
  state = editorReducer(state, { type: "update-guided-point", pathId: "path", pointId: "point", patch: { title: "Renamed" } });
  expect(point()).toMatchObject({ cameraHeight: 3.25, cameraYaw: 0.5, cameraPitch: 0.2, position: [5, 6] });
  expect(state.scene.guidedPaths![0].points[1].cameraHeight).toBe(0.8);
  for (const height of [-0.1, 20.1, NaN, Infinity]) {
    const invalid = structuredClone(state.scene);
    invalid.guidedPaths![0].points[0].cameraHeight = height;
    expect(ExhibitionSceneDocumentSchema.safeParse(invalid).success).toBe(false);
  }
  for (const height of [0, 20]) {
    const valid = structuredClone(state.scene);
    valid.guidedPaths![0].points[0].cameraHeight = height;
    expect(ExhibitionSceneDocumentSchema.safeParse(valid).success).toBe(true);
  }
});

it("preserves full rotations on all three axes through save/reload and undo/redo", () => {
  for (const axis of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]) {
      const orientation = new Quaternion().setFromEuler(new Euler(0.2, 0.3, 0.4, "YXZ"));
      orientation.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
      const euler = new Euler().setFromQuaternion(orientation, "YXZ");
      const scene = createDefaultScene();
      scene.guidedPaths = [{ id: "path", title: "Path", levelId: scene.activeLevelId, visible: true, points: [
        { id: "point", title: "Point", order: 1, visitDurationSeconds: 5, position: [1, 2], cameraHeight: 2.5 },
      ] }];
      let state = createInitialEditorState(scene);
      state = editorReducer(state, { type: "update-guided-point", pathId: "path", pointId: "point", patch: {
        cameraPitch: euler.x, cameraYaw: euler.y, cameraRoll: euler.z,
      } });
      expect(state.past).toHaveLength(1);
      const saved = ExhibitionSceneDocumentSchema.parse(JSON.parse(JSON.stringify(state.scene))).guidedPaths![0].points[0];
      const restored = new Quaternion().setFromEuler(new Euler(saved.cameraPitch, saved.cameraYaw, saved.cameraRoll, "YXZ"));
      expect(Math.abs(restored.dot(orientation))).toBeCloseTo(1, 10);
      expect(saved).toMatchObject({ position: [1, 2], cameraHeight: 2.5 });
      state = editorReducer(state, { type: "undo" });
      expect(state.scene.guidedPaths![0].points[0].cameraRoll).toBeUndefined();
      state = editorReducer(state, { type: "redo" });
      expect(state.scene.guidedPaths![0].points[0].cameraRoll).toBe(euler.z);
    }
  }
});
