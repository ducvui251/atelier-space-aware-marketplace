"use client";

import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Billboard, Grid, Line, OrbitControls, Text, TransformControls, PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
import { DEFAULT_GUIDED_CAMERA_HEIGHT, MIN_GUIDED_CAMERA_HEIGHT, MAX_GUIDED_CAMERA_HEIGHT, type ExhibitionSceneDecoration, type ExhibitionSceneDocument, type ExhibitionSceneDoor, type ExhibitionSceneLevel, type ExhibitionSceneLight, type ExhibitionSceneStair, type ExhibitionSceneStyle, type ExhibitionSceneWall, type ExhibitionSceneWindow, type SceneWall } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { ExhibitionSceneRenderer } from "@/components/spatial/ExhibitionSceneRenderer";
import { PlacedLights, spotlightHalfAngle } from "@/components/spatial/exhibition/PlacedLights";
import { PlacedDecorations } from "@/components/spatial/exhibition/PlacedDecorations";
import type { DerivedRoofLoop } from "@/components/spatial/roof-geometry";
import type { EditorCameraPose, EditorTool, WallEndpoint } from "./editor-state";
import { clampPointToWorkspace, EDITOR_WORKSPACE_SIZE, snapPoint } from "./editor-state";
import { getWallMeshTransform } from "@/components/spatial/wall-geometry";
import { KeyboardCameraControls, type OrbitControlsHandle } from "./KeyboardCameraControls";

import { PlacementPreview, type PlacementTarget, type PlacementTool } from "./PlacementPreview";

interface ExhibitionEditorViewportProps {
  showWorkspaceGrid?: boolean;
  minCameraDistance?: number;
  level: ExhibitionSceneLevel;
  scene?: ExhibitionSceneDocument;
  walls: ExhibitionSceneWall[];
  placementOnlyWallIds?: string[];
  doors: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  tool?: EditorTool;
  roofLoops: DerivedRoofLoop[];
  showCeilings: boolean;
  roomTemplateId?: string;
  style?: ExhibitionSceneStyle;
  readOnly?: boolean;
  cameraPoseRef?: { current: EditorCameraPose | null };
  onWallPointerMove?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onWallPointerDown?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  sceneContent?: ReactNode;
  rotationPivotPicking?: boolean;
  rotationPivotPlanePoint?: [number, number, number];
  onRotationPivotPick?: (point: [number, number, number]) => void;
  groundPlacementEnabled?: boolean;
  placementPreview?: PlacementTool;
  showLightMarkers?: boolean;
  selectedLightId?: string | null;
  onSelectLight?: (id: string) => void;
  onLightTransform?: (id: string, position: [number, number, number]) => void;
  selectedDecorationId?: string | null;
  decorationTransformMode?: "translate" | "rotate";
  onSelectDecoration?: (id: string) => void;
  onDecorationTransform?: (id: string, position: [number, number], rotationY: number) => void;
  guidedPoints?: { id: string; pathId: string; title: string; order: number; position: [number, number]; selected?: boolean }[];
  guidedCameraPoint?: { id: string; title: string; position: [number, number]; yaw: number; pitch: number; roll: number; height: number };
  guidedCameraRotationRef?: { current: { pointId: string; yaw: number; pitch: number; roll: number; height: number; position: [number, number] } };
  onDeselectGuidedPoint?: () => void;
  onDeselect?: () => void;
  onSelectGuidedPoint?: (pathId: string, pointId: string) => void;
  guidedCameraMode?: "translate" | "rotate";
  onGuidedCameraModeChange?: (mode: "translate" | "rotate") => void;
  onGuidedCameraHeightPreview?: (preview: { pointId: string; height: number } | null) => void;
  onGuidedCameraMoveCommit?: (pointId: string, position: [number, number], height: number) => void;
  onGuidedCameraRotationCommit?: (pointId: string, yaw: number, pitch: number, roll: number) => void;
  selectedWallId: string | null;
  selectedStructure?: { kind: "door" | "window" | "stair"; id: string } | null;
  onSelectStructure?: (kind: "door" | "window" | "stair", id: string) => void;
  onOpeningMove?: (kind: "door" | "window", id: string, along: number) => void;
  onStairTransform?: (id: string, position: [number, number], rotationY: number) => void;
  wallTransformMode?: "translate" | "rotate";
  onWallTransformCommit?: (wallId: string, patch: Partial<ExhibitionSceneWall>) => void;
  onBeginTransform?: () => void;
  onEndTransform?: () => void;
  onSelectWall: (wallId: string) => void;
  onPaintWallpaper?: (wallId: string) => void;
  onGroundPointerDown: (point: [number, number]) => boolean;
  onGroundPointerUp: (point: [number, number]) => void;
  onGroundPointerCancel: () => void;
  /** A left click on the floor, not a drag. Only reported while `groundPlacementEnabled`. */
  onGroundClick?: (point: [number, number]) => void;
  onPlaceDoor?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onPlaceWindow?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onBeginWallEndpointDrag: (wallId: string, endpoint: WallEndpoint) => void;
  onMoveWallEndpoint: (wallId: string, endpoint: WallEndpoint, point: [number, number]) => void;
  onEndWallEndpointDrag: () => void;
}

/**
 * A press on a gizmo handle also reaches whatever lies behind it, so selection is ignored while this is set.
 * It is cleared one task after the release because the click is dispatched after the gizmo's mouse up.
 */
type GizmoPress = { current: boolean };

function releaseGizmoPress(press: GizmoPress) {
  window.setTimeout(() => { press.current = false; });
}

function SpotlightRangeGuide({ direction, distance, beamWidth }: Pick<ExhibitionSceneLight, "direction" | "distance" | "beamWidth">) {
  const aim = new THREE.Vector3(...(direction ?? [0, -1, 0]));
  if (aim.lengthSq() === 0 || distance <= 0) return null;
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), aim.normalize());
  const angle = spotlightHalfAngle(beamWidth);
  const radius = distance * Math.sin(angle);
  const depth = distance * Math.cos(angle);
  const origin: [number, number, number] = [0, 0, 0];
  const ring = Array.from({ length: 33 }, (_, index) => {
    const angle = index * Math.PI / 16;
    return [radius * Math.cos(angle), radius * Math.sin(angle), depth] as [number, number, number];
  });
  const guideStyle = { color: "#fbbf24", transparent: true, depthTest: false, depthWrite: false };

  return <group quaternion={rotation} name="Spotlight range guide">
    <Line points={[origin, [0, 0, distance]]} {...guideStyle} opacity={0.85} dashed dashSize={0.24} gapSize={0.14} raycast={() => undefined} />
    <Line points={ring} {...guideStyle} opacity={0.55} raycast={() => undefined} />
    {[0, 8, 16, 24].map((index) => <Line key={index} points={[origin, ring[index]]} {...guideStyle} opacity={0.42} raycast={() => undefined} />)}
    <mesh position={[0, 0, distance]} raycast={() => undefined}>
      <sphereGeometry args={[0.085, 8, 6]} />
      <meshBasicMaterial {...guideStyle} />
    </mesh>
  </group>;
}

function LightTransformGizmo({ light, level, press, onCommit }: { light: ExhibitionSceneLight; level: ExhibitionSceneLevel; press: GizmoPress; onCommit: NonNullable<ExhibitionEditorViewportProps["onLightTransform"]> }) {
  const group = useRef<THREE.Group>(null!);
  const changed = useRef(false);
  const shown: ExhibitionSceneLight = { ...light, position: [0, 0, 0] };
  return <TransformControls object={group} mode="translate" space="world" size={0.8}
    onMouseDown={() => { press.current = true; changed.current = false; }}
    onObjectChange={() => { changed.current = true; }}
    onMouseUp={() => {
      releaseGizmoPress(press);
      if (!changed.current || !group.current) return;
      const p = group.current.position;
      onCommit(light.id, [THREE.MathUtils.clamp(p.x, -25, 25), THREE.MathUtils.clamp(p.y - level.elevation, 0, 20), THREE.MathUtils.clamp(p.z, -25, 25)]);
      changed.current = false;
    }}>
    <group ref={group} position={[light.position[0], level.elevation + light.position[1], light.position[2]]}>
      <PlacedLights lights={[shown]} levels={[{ ...level, elevation: 0 }]} editor />
      <SpotlightRangeGuide direction={light.direction} distance={light.distance} beamWidth={light.beamWidth} />
    </group>
  </TransformControls>;
}

/** Drops a prop whose model fails to load, so the rest of the editor keeps working. */
class PropBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Props in the editor and its previews. Each one has its own Suspense, so a loading model never blanks the room or
 * the other props, and its own error boundary. Only props on `selectableLevelId` can be selected.
 */
export function EditorDecorations({ decorations = [], levels, selectableLevelId, onSelect }: { decorations?: ExhibitionSceneDecoration[]; levels?: ExhibitionSceneLevel[]; selectableLevelId?: string; onSelect?: (id: string) => void }) {
  return decorations.map((decoration) => <PropBoundary key={decoration.id}><Suspense fallback={null}><PlacedDecorations decorations={[decoration]} levels={levels} onSelect={decoration.levelId === selectableLevelId ? onSelect : undefined} /></Suspense></PropBoundary>);
}

/** Moves a prop across its floor or turns it upright. The prop is drawn inside the gizmo instead of in the list. */
function DecorationTransformGizmo({ decoration, level, mode, press, onSelect, onCommit }: { decoration: ExhibitionSceneDecoration; level: ExhibitionSceneLevel; mode: "translate" | "rotate"; press: GizmoPress; onSelect?: (id: string) => void; onCommit: NonNullable<ExhibitionEditorViewportProps["onDecorationTransform"]> }) {
  const group = useRef<THREE.Group>(null!);
  const changed = useRef(false);
  const shown: ExhibitionSceneDecoration = { ...decoration, position: [0, 0], rotationY: 0 };
  return <TransformControls object={group} mode={mode} space="world" size={0.8} rotationSnap={Math.PI / 180}
    showX={mode === "translate"} showY={mode === "rotate"} showZ={mode === "translate"}
    onMouseDown={() => { press.current = true; changed.current = false; }}
    onObjectChange={() => { changed.current = true; }}
    onMouseUp={() => {
      releaseGizmoPress(press);
      if (!changed.current || !group.current) return;
      const p = group.current.position;
      p.set(THREE.MathUtils.clamp(p.x, -25, 25), level.elevation, THREE.MathUtils.clamp(p.z, -25, 25));
      onCommit(decoration.id, [p.x, p.z], group.current.rotation.y);
      changed.current = false;
    }}>
    {/* "YXZ" reads a turn past 90 degrees back as one Y angle; the default order folds it into X and Z. */}
    <group ref={group} position={[decoration.position[0], level.elevation, decoration.position[1]]} rotation={[0, decoration.rotationY, 0, "YXZ"]}>
      {/* The selected prop keeps its handlers, so a press on it does not reach the wall behind. */}
      <EditorDecorations decorations={[shown]} levels={[{ ...level, elevation: 0 }]} selectableLevelId={level.id} onSelect={onSelect} />
    </group>
  </TransformControls>;
}

type PointerCaptureTarget = EventTarget & {
  setPointerCapture: (pointerId: number) => void;
  releasePointerCapture: (pointerId: number) => void;
};

function getPointerCaptureTarget(target: EventTarget | null) {
  if (!target || typeof (target as PointerCaptureTarget).setPointerCapture !== "function") return null;
  return target as PointerCaptureTarget;
}

export function Ground({
  elevation,
  onPlace,
  onHover,
  onHoverEnd,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onDeselect,
}: {
  onDeselect?: () => void;
  elevation: number;
  /** A click, reported on release with the pressed point, so that dragging to orbit places nothing. */
  onPlace?: (point: [number, number]) => void;
  onHover?: (point: [number, number]) => void;
  onHoverEnd?: () => void;
  onPointerDown: (point: [number, number], clientX: number, clientY: number) => void;
  onPointerUp: (point: [number, number], clientX: number, clientY: number) => void;
  onPointerCancel: () => void;
}) {
  const activePointerId = useRef<number | null>(null);
  const pressed = useRef<{ point: [number, number]; clientX: number; clientY: number } | null>(null);

  function releasePointer(event: { pointerId: number; target: EventTarget | null }) {
    if (activePointerId.current !== event.pointerId) return false;
    getPointerCaptureTarget(event.target)?.releasePointerCapture(event.pointerId);
    activePointerId.current = null;
    return true;
  }

  return (
    <mesh
      onClick={onDeselect ? (event) => { if (event.button === 0 && !event.altKey && event.delta <= 2) onDeselect(); } : undefined}
      position={[0, elevation - 0.02, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerMove={onHover ? (event) => {
        if (event.altKey || event.buttons) onHoverEnd?.();
        else onHover([event.point.x, event.point.z]);
      } : undefined}
      onPointerOut={onHoverEnd}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (event.altKey) {
          event.stopPropagation();
          return;
        }
        event.stopPropagation();
        activePointerId.current = event.pointerId;
        getPointerCaptureTarget(event.target)?.setPointerCapture(event.pointerId);
        pressed.current = { point: [event.point.x, event.point.z], clientX: event.clientX, clientY: event.clientY };
        onPointerDown(pressed.current.point, event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (!releasePointer(event)) return;
        onPointerUp([event.point.x, event.point.z], event.clientX, event.clientY);
        const start = pressed.current;
        if (start && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) <= 2) onPlace?.(start.point);
      }}
      onPointerCancel={(event) => {
        event.stopPropagation();
        if (!releasePointer(event)) return;
        onPointerCancel();
      }}
    >
      <planeGeometry args={[EDITOR_WORKSPACE_SIZE, EDITOR_WORKSPACE_SIZE]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

const WORKSPACE_BOUNDARY_POINTS: [number, number, number][] = [
  [-EDITOR_WORKSPACE_SIZE / 2, 0, -EDITOR_WORKSPACE_SIZE / 2],
  [EDITOR_WORKSPACE_SIZE / 2, 0, -EDITOR_WORKSPACE_SIZE / 2],
  [EDITOR_WORKSPACE_SIZE / 2, 0, EDITOR_WORKSPACE_SIZE / 2],
  [-EDITOR_WORKSPACE_SIZE / 2, 0, EDITOR_WORKSPACE_SIZE / 2],
  [-EDITOR_WORKSPACE_SIZE / 2, 0, -EDITOR_WORKSPACE_SIZE / 2],
];

function WorkspaceBoundary({ elevation }: { elevation: number }) {
  return (
    <Line
      points={WORKSPACE_BOUNDARY_POINTS}
      position={[0, elevation + 0.02, 0]}
      color="#52677b"
      lineWidth={1.5}
    />
  );
}

function GuidedPointMarkers({ points, elevation, onSelectPoint }: { points: NonNullable<ExhibitionEditorViewportProps["guidedPoints"]>; elevation: number; onSelectPoint?: (pathId: string, pointId: string) => void }) {
  return points.map((point) => (
    <group key={point.id} position={[point.position[0], elevation + 0.08, point.position[1]]} onClick={onSelectPoint ? (event) => event.stopPropagation() : undefined} onPointerDown={onSelectPoint ? (event) => { if (event.button === 0) { event.stopPropagation(); onSelectPoint(point.pathId, point.id); } } : undefined}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.28, 24]} />
        <meshBasicMaterial color={point.selected ? "#0284c7" : "#ffffff"} depthTest={false} />
      </mesh>
      <Billboard position={[0, 0.08, 0]}>
        <mesh position={[0, 0.13, 0]} renderOrder={30}>
          <circleGeometry args={[0.14, 24]} />
          <meshBasicMaterial color={point.selected ? "#0ea5e9" : "#ffffff"} depthTest={false} depthWrite={false} />
        </mesh>
        <Text position={[0, 0.13, 0.01]} fontSize={0.16} color={point.selected ? "#ffffff" : "#0369a1"} anchorX="center" anchorY="middle" renderOrder={31}>
          {point.order}
        </Text>
        <mesh position={[0, -0.12, 0]} renderOrder={30}>
          <planeGeometry args={[Math.max(0.55, point.title.length * 0.1), 0.19]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.82} depthTest={false} depthWrite={false} />
        </mesh>
        <Text position={[0, -0.12, 0.01]} fontSize={0.12} color="#ffffff" anchorX="center" anchorY="middle" renderOrder={31}>
          {point.title}
        </Text>
      </Billboard>
    </group>
  ));
}

function StructureTransformGizmo({ selected, walls, doors, windows, stairs, elevation, mode, onWallCommit, onOpeningMove, onStairTransform, onBeginTransform, onEndTransform }: {
  selected: NonNullable<ExhibitionEditorViewportProps["selectedStructure"]>;
  walls: ExhibitionSceneWall[]; doors: ExhibitionSceneDoor[]; windows: ExhibitionSceneWindow[]; stairs: ExhibitionSceneStair[];
  elevation: number; mode: "translate" | "rotate";
  onWallCommit?: ExhibitionEditorViewportProps["onWallTransformCommit"];
  onOpeningMove?: ExhibitionEditorViewportProps["onOpeningMove"];
  onStairTransform?: ExhibitionEditorViewportProps["onStairTransform"];
  onBeginTransform?: ExhibitionEditorViewportProps["onBeginTransform"];
  onEndTransform?: ExhibitionEditorViewportProps["onEndTransform"];
}) {
  const stair = selected.kind === "stair" ? stairs.find((item) => item.id === selected.id) : undefined;
  const opening = (selected.kind === "door" ? doors : windows).find((item) => item.id === selected.id);
  const wall = walls.find((item) => item.id === opening?.wallId);
  const object = useMemo(() => new THREE.Object3D(), []);
  const changed = useRef(false);
  const dragging = useRef(false);
  const syncStructure = useCallback(() => {
    if (stair) {
      object.position.set(stair.position[0], elevation + 1, stair.position[1]);
      object.rotation.y = stair.rotationY ?? 0;
    } else if (opening && wall) {
      const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      object.position.set(wall.start[0] + (wall.end[0] - wall.start[0]) * opening.along / length, elevation + 1.5, wall.start[1] + (wall.end[1] - wall.start[1]) * opening.along / length);
      object.rotation.y = -Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0]);
    }
  }, [object, stair, opening, wall, elevation]);
  useEffect(() => { if (!dragging.current) syncStructure(); }, [syncStructure]);

  function updateStructure() {
    if (stair) onStairTransform?.(stair.id, [object.position.x, object.position.z], object.rotation.y);
    else if (wall && opening && selected.kind !== "stair") {
      const dx = wall.end[0] - wall.start[0]; const dz = wall.end[1] - wall.start[1];
      onOpeningMove?.(selected.kind, opening.id, ((object.position.x - wall.start[0]) * dx + (object.position.z - wall.start[1]) * dz) / Math.hypot(dx, dz));
    }
  }

  if (wall && mode === "rotate" && onWallCommit) return <WallTransformGizmo key={wall.id} wall={wall} elevation={elevation} mode={mode} onCommit={onWallCommit} onBegin={onBeginTransform} onEnd={onEndTransform} />;
  if (!stair && !wall) return null;
  return <>
    <primitive object={object} />
    <TransformControls object={object} mode={mode} space={stair ? "world" : "local"} showX={mode === "translate"} showY={mode === "rotate"} showZ={Boolean(stair) && mode === "translate"} size={0.8}
      onMouseDown={() => { changed.current = false; dragging.current = true; onBeginTransform?.(); }}
      onObjectChange={() => {
        if (!dragging.current) return;
        changed.current = true;
        if (onBeginTransform && onEndTransform) updateStructure();
      }}
      onMouseUp={() => {
        if (!dragging.current) return;
        if (changed.current) updateStructure();
        dragging.current = false;
        changed.current = false;
        syncStructure();
        onEndTransform?.();
      }} />
  </>;
}

function WallTransformGizmo({ wall, elevation, mode, onCommit, onBegin, onEnd }: {
  wall: ExhibitionSceneWall;
  elevation: number;
  mode: "translate" | "rotate";
  onCommit: NonNullable<ExhibitionEditorViewportProps["onWallTransformCommit"]>;
  onBegin?: () => void;
  onEnd?: () => void;
}) {
  const object = useMemo(() => new THREE.Object3D(), []);
  const changed = useRef(false);
  const dragging = useRef(false);
  const originalWall = useRef(wall);
  const syncWall = useCallback(() => {
    object.position.set((wall.start[0] + wall.end[0]) / 2, elevation + wall.height / 2, (wall.start[1] + wall.end[1]) / 2);
    object.rotation.set(0, 0, 0);
  }, [object, wall, elevation]);
  useEffect(() => { if (!dragging.current) syncWall(); }, [syncWall]);

  function updateWall() {
    const initial = originalWall.current;
    const dx = (initial.end[0] - initial.start[0]) / 2;
    const dz = (initial.end[1] - initial.start[1]) / 2;
    const cos = Math.cos(object.rotation.y);
    const sin = Math.sin(object.rotation.y);
    const x = dx * cos + dz * sin;
    const z = dz * cos - dx * sin;
    onCommit(wall.id, { start: [object.position.x - x, object.position.z - z], end: [object.position.x + x, object.position.z + z] });
  }

  return <>
    <primitive object={object} />
    <TransformControls object={object} mode={mode} space="world" showX={mode === "translate"} showY={mode === "rotate"} showZ={mode === "translate"} size={0.8}
      onMouseDown={() => { originalWall.current = wall; changed.current = false; dragging.current = true; onBegin?.(); }}
      onObjectChange={() => {
        if (!dragging.current) return;
        changed.current = true;
        if (onBegin && onEnd) updateWall();
      }}
      onMouseUp={() => {
        if (!dragging.current) return;
        if (changed.current) updateWall();
        dragging.current = false;
        changed.current = false;
        syncWall();
        onEnd?.();
      }} />
  </>;
}

function GuidedCameraGizmo({
  point,
  elevation,
  rotationRef,
  onCommit,
  mode,
  onHeightPreview,
  onMoveCommit,
}: {
  point: NonNullable<ExhibitionEditorViewportProps["guidedCameraPoint"]>;
  elevation: number;
  rotationRef: { current: { pointId: string; yaw: number; pitch: number; roll: number; height: number; position: [number, number] } };
  onCommit?: (pointId: string, yaw: number, pitch: number, roll: number) => void;
  mode: "translate" | "rotate";
  onHeightPreview?: ExhibitionEditorViewportProps["onGuidedCameraHeightPreview"];
  onMoveCommit?: ExhibitionEditorViewportProps["onGuidedCameraMoveCommit"];
}) {
  const changed = useRef(false);
  useEffect(() => () => onHeightPreview?.(null), [point.id, onHeightPreview]);
  const [pointX, pointZ] = point.position;
  const cameraObject = useMemo(() => {
    const object = new THREE.Object3D();
    object.name = point.id;
    object.position.set(pointX, elevation + point.height, pointZ);
    object.rotation.order = "YXZ";
    object.rotation.set(point.pitch, point.yaw, point.roll);
    return object;
  }, [point.id, elevation, point.height, point.pitch, pointX, pointZ, point.yaw, point.roll]);

  function updatePreview() {
    changed.current = true;
    const height = THREE.MathUtils.clamp(cameraObject.position.y - elevation, MIN_GUIDED_CAMERA_HEIGHT, MAX_GUIDED_CAMERA_HEIGHT);
    const position = clampPointToWorkspace([cameraObject.position.x, cameraObject.position.z]);
    cameraObject.position.set(position[0], elevation + height, position[1]);
    // Read Three's normalized Euler angles without discarding roll or limiting rotation.
    const { x: pitch, y: yaw, z: roll } = cameraObject.rotation;
    rotationRef.current = { pointId: point.id, yaw, pitch, roll, height, position };
    if (mode === "translate") onHeightPreview?.({ pointId: point.id, height });
  }

  return (
    <>
      {/* Keep the controlled object outside: Drei reattaches when its children change. */}
      <TransformControls
        object={cameraObject}
        mode={mode}
        space="world"
        showX
        showY
        showZ
        size={0.8}
        onObjectChange={updatePreview}
        onMouseDown={() => { changed.current = false; }}
        onMouseUp={() => {
          if (changed.current) {
            if (mode === "translate") {
              const preview = rotationRef.current;
              if (preview.height !== point.height || preview.position[0] !== point.position[0] || preview.position[1] !== point.position[1]) {
                onMoveCommit?.(point.id, preview.position, preview.height);
              }
            }
            else onCommit?.(point.id, rotationRef.current.yaw, rotationRef.current.pitch, rotationRef.current.roll);
          }
          onHeightPreview?.(null);
          changed.current = false;
        }}
      />
      <primitive object={cameraObject}>
        <mesh renderOrder={40}>
          <boxGeometry args={[0.18, 0.14, 0.12]} />
          <meshBasicMaterial color="#0ea5e9" depthTest={false} depthWrite={false} />
        </mesh>
        <Line
          points={[[0, 0, 0], [-0.22, -0.13, -0.4], [0.22, -0.13, -0.4], [0, 0, 0], [0.22, 0.13, -0.4], [-0.22, 0.13, -0.4], [0, 0, 0], [-0.22, -0.13, -0.4], [-0.22, 0.13, -0.4], [0.22, 0.13, -0.4], [0.22, -0.13, -0.4]]}
          color="#0ea5e9"
          lineWidth={1.5}
          depthTest={false}
        />
      </primitive>
    </>
  );
}

function GuidedCameraPreview({
  point,
  level,
  scene,
  walls,
  placementOnlyWallIds,
  doors,
  windows,
  stairs,
  roomTemplateId,
  style,
  roofLoops,
  rotationRef,
  sceneContent,
}: {
  point: NonNullable<ExhibitionEditorViewportProps["guidedCameraPoint"]>;
  level: ExhibitionSceneLevel;
  scene?: ExhibitionSceneDocument;
  walls: ExhibitionSceneWall[];
  placementOnlyWallIds?: string[];
  doors: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  roomTemplateId?: string;
  style?: ExhibitionSceneStyle;
  roofLoops: DerivedRoofLoop[];
  rotationRef: { current: { pointId: string; yaw: number; pitch: number; roll: number; height: number; position: [number, number] } };
  sceneContent?: ReactNode;
}) {
  const previewCameraRef = useRef<THREE.PerspectiveCamera>(null);
  useFrame(() => {
    const camera = previewCameraRef.current;
    if (!camera) return;
    const rotation = rotationRef.current.pointId === point.id ? rotationRef.current : point;
    camera.position.set(rotation.position[0], level.elevation + rotation.height, rotation.position[1]);
    camera.rotation.order = "YXZ";
    camera.rotation.set(rotation.pitch, rotation.yaw, rotation.roll);
    camera.updateMatrixWorld();
  });

  return (
    <>
      <PerspectiveCamera ref={previewCameraRef} makeDefault fov={58} near={0.05} far={240} />
      <ExhibitionSceneRenderer
        level={level}
        levels={scene?.levels}
        activeLevelId={level.id}
        walls={scene ? [...scene.walls, ...walls.filter((wall) => placementOnlyWallIds?.includes(wall.id))] : walls}
        placementOnlyWallIds={placementOnlyWallIds}
        doors={scene?.doors ?? doors}
        windows={scene?.windows ?? windows}
        stairs={scene?.stairs ?? stairs}
        templateId={roomTemplateId}
        style={style}
        roofLoops={roofLoops}
        showCeilings={false}
      />
      <PlacedLights lights={scene?.lights} levels={scene?.levels} />
      <EditorDecorations decorations={scene?.decorations} levels={scene?.levels} />
      {sceneContent}
    </>
  );
}

function WallSnapMarker({ point, elevation }: { point: [number, number]; elevation: number }) {
  return (
    <Billboard position={[point[0], elevation + 0.12, point[1]]}>
      <mesh renderOrder={40}>
        <ringGeometry args={[0.18, 0.26, 24]} />
        <meshBasicMaterial color="#16a34a" depthTest={false} depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

function DimensionLabel({
  position,
  lineStart,
  lineEnd,
  value,
}: {
  position: [number, number, number];
  lineStart: [number, number, number];
  lineEnd: [number, number, number];
  value: string;
}) {
  const labelRef = useRef<HTMLDivElement | null>(null);
  const projectedPosition = useMemo(() => new THREE.Vector3(), []);
  const projectedStart = useMemo(() => new THREE.Vector3(), []);
  const projectedEnd = useMemo(() => new THREE.Vector3(), []);
  const { camera, gl } = useThree();

  useEffect(() => {
    const container = gl.domElement.parentElement;
    if (!container) return undefined;

    const label = document.createElement("div");
    Object.assign(label.style, {
      position: "absolute",
      zIndex: "20",
      transform: "translate(-50%, -50%)",
      padding: "4px 8px",
      borderRadius: "2px",
      background: "#087bc8",
      color: "#ffffff",
      font: "600 14px/1.2 ui-sans-serif, system-ui, sans-serif",
      whiteSpace: "nowrap",
      pointerEvents: "none",
      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
    });
    container.appendChild(label);
    labelRef.current = label;

    return () => {
      label.remove();
      labelRef.current = null;
    };
  }, [gl]);

  useEffect(() => {
    if (labelRef.current) labelRef.current.textContent = value;
  }, [value]);

  useFrame(() => {
    const label = labelRef.current;
    const container = gl.domElement.parentElement;
    if (!label || !container) return;

    projectedPosition.set(...position).project(camera);
    projectedStart.set(...lineStart).project(camera);
    projectedEnd.set(...lineEnd).project(camera);
    const visible = projectedPosition.z >= -1 && projectedPosition.z <= 1
      && Math.abs(projectedPosition.x) <= 1
      && Math.abs(projectedPosition.y) <= 1;
    label.style.display = visible ? "block" : "none";
    if (!visible) return;

    const canvasBounds = gl.domElement.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    let normalX = (projectedEnd.y - projectedStart.y) * canvasBounds.height / 2;
    let normalY = (projectedEnd.x - projectedStart.x) * canvasBounds.width / 2;
    const normalLength = Math.hypot(normalX, normalY);
    if (normalLength > 0.001) {
      normalX /= normalLength;
      normalY /= normalLength;
    } else {
      normalX = 0;
      normalY = 1;
    }
    if (normalY < -0.05 || (Math.abs(normalY) <= 0.05 && normalX < 0)) {
      normalX *= -1;
      normalY *= -1;
    }

    const offset = Math.abs(normalX) * label.offsetWidth / 2 + Math.abs(normalY) * label.offsetHeight / 2 + 6;
    const centerX = (projectedPosition.x + 1) * canvasBounds.width / 2 + normalX * offset;
    const centerY = (1 - projectedPosition.y) * canvasBounds.height / 2 + normalY * offset;
    label.style.left = `${canvasBounds.left - containerBounds.left + centerX}px`;
    label.style.top = `${canvasBounds.top - containerBounds.top + centerY}px`;
  });

  return null;
}

function WallDrawPreview({ start, end, baseY }: { start: [number, number]; end: [number, number]; baseY: number }) {
  const [startX, startZ] = start;
  const [endX, endZ] = end;
  const dx = endX - startX;
  const dz = endZ - startZ;
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length) || length < 0.001) return null;

  const directionX = dx / length;
  const directionZ = dz / length;
  const normalX = -directionZ;
  const normalZ = directionX;
  const y = baseY + 0.14;
  const capHalfLength = 0.22;
  const offset = 0.45;
  const wallStart: [number, number, number] = [startX, y, startZ];
  const wallEnd: [number, number, number] = [endX, y, endZ];
  const startCapA: [number, number, number] = [startX - normalX * capHalfLength, y, startZ - normalZ * capHalfLength];
  const startCapB: [number, number, number] = [startX + normalX * capHalfLength, y, startZ + normalZ * capHalfLength];
  const endCapA: [number, number, number] = [endX - normalX * capHalfLength, y, endZ - normalZ * capHalfLength];
  const endCapB: [number, number, number] = [endX + normalX * capHalfLength, y, endZ + normalZ * capHalfLength];
  const dimensionStart: [number, number, number] = [startX + normalX * offset, y + 0.02, startZ + normalZ * offset];
  const dimensionEnd: [number, number, number] = [endX + normalX * offset, y + 0.02, endZ + normalZ * offset];
  const tickHalfLength = 0.18;
  const dimensionStartA: [number, number, number] = [dimensionStart[0] - normalX * tickHalfLength, dimensionStart[1], dimensionStart[2] - normalZ * tickHalfLength];
  const dimensionStartB: [number, number, number] = [dimensionStart[0] + normalX * tickHalfLength, dimensionStart[1], dimensionStart[2] + normalZ * tickHalfLength];
  const dimensionEndA: [number, number, number] = [dimensionEnd[0] - normalX * tickHalfLength, dimensionEnd[1], dimensionEnd[2] - normalZ * tickHalfLength];
  const dimensionEndB: [number, number, number] = [dimensionEnd[0] + normalX * tickHalfLength, dimensionEnd[1], dimensionEnd[2] + normalZ * tickHalfLength];
  const labelPosition: [number, number, number] = [(dimensionStart[0] + dimensionEnd[0]) / 2, y + 0.08, (dimensionStart[2] + dimensionEnd[2]) / 2];

  return (
    <group renderOrder={11}>
      <Line points={[wallStart, wallEnd]} color="#1da1ff" lineWidth={4} depthTest={false} renderOrder={10} />
      <Line points={[startCapA, startCapB]} color="#ffffff" lineWidth={3} depthTest={false} renderOrder={10} />
      <Line points={[endCapA, endCapB]} color="#ffffff" lineWidth={3} depthTest={false} renderOrder={10} />
      <Line points={[dimensionStart, dimensionEnd]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <Line points={[dimensionStartA, dimensionStartB]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <Line points={[dimensionEndA, dimensionEndB]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <DimensionLabel position={labelPosition} lineStart={dimensionStart} lineEnd={dimensionEnd} value={`${length.toFixed(1)} m`} />
    </group>
  );
}

function DimensionOverlay({ wall, baseY }: { wall: ExhibitionSceneWall; baseY: number }) {
  const transform = getWallMeshTransform(wall, baseY);
  if (!transform) return null;

  const [startX, startZ] = wall.start;
  const [endX, endZ] = wall.end;
  const dx = endX - startX;
  const dz = endZ - startZ;
  const length = transform.length;
  const normalX = -dz / length;
  const normalZ = dx / length;
  const offset = Math.max(wall.thickness * 2, 0.35);
  const tickHalfLength = 0.2;
  const y = baseY + 0.12;
  const dimensionStart: [number, number, number] = [startX + normalX * offset, y, startZ + normalZ * offset];
  const dimensionEnd: [number, number, number] = [endX + normalX * offset, y, endZ + normalZ * offset];
  const startTickA: [number, number, number] = [dimensionStart[0] - normalX * tickHalfLength, y, dimensionStart[2] - normalZ * tickHalfLength];
  const startTickB: [number, number, number] = [dimensionStart[0] + normalX * tickHalfLength, y, dimensionStart[2] + normalZ * tickHalfLength];
  const endTickA: [number, number, number] = [dimensionEnd[0] - normalX * tickHalfLength, y, dimensionEnd[2] - normalZ * tickHalfLength];
  const endTickB: [number, number, number] = [dimensionEnd[0] + normalX * tickHalfLength, y, dimensionEnd[2] + normalZ * tickHalfLength];
  const labelPosition: [number, number, number] = [(dimensionStart[0] + dimensionEnd[0]) / 2, y + 0.08, (dimensionStart[2] + dimensionEnd[2]) / 2];

  return (
    <group renderOrder={10}>
      <Line points={[dimensionStart, dimensionEnd]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <Line points={[startTickA, startTickB]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <Line points={[endTickA, endTickB]} color="#ffffff" lineWidth={2.5} depthTest={false} renderOrder={10} />
      <DimensionLabel position={labelPosition} lineStart={dimensionStart} lineEnd={dimensionEnd} value={`${length.toFixed(1)} m`} />
    </group>
  );
}

interface DragTarget {
  wallId: string;
  endpoint: WallEndpoint;
}

function ExhibitionEditorScene({
  showWorkspaceGrid = true,
  minCameraDistance = 4,
  level,
  scene,
  walls,
  placementOnlyWallIds = [],
  doors,
  windows,
  stairs,
  tool = "select",
  roofLoops,
  showCeilings,
  roomTemplateId = "white-cube",
  style,
  readOnly = false,
  cameraPoseRef,
  onWallPointerMove,
  onWallPointerDown,
  rotationPivotPicking = false,
  rotationPivotPlanePoint,
  onRotationPivotPick,
  groundPlacementEnabled = false,
  placementPreview,
  showLightMarkers = true,
  selectedLightId,
  onSelectLight,
  onLightTransform,
  selectedDecorationId,
  decorationTransformMode = "translate",
  onSelectDecoration,
  onDecorationTransform,
  guidedPoints = [],
  guidedCameraPoint,
  guidedCameraRotationRef,
  onSelectGuidedPoint,
  onGuidedCameraRotationCommit,
  guidedCameraMode = "translate",
  onGuidedCameraHeightPreview,
  onGuidedCameraMoveCommit,
  selectedWallId,
  wallTransformMode,
  selectedStructure,
  onSelectStructure,
  onOpeningMove,
  onStairTransform,
  onWallTransformCommit,
  onBeginTransform,
  onEndTransform,
  onSelectWall,
  onDeselect,
  onPaintWallpaper,
  onGroundPointerDown,
  onGroundPointerUp,
  onGroundPointerCancel,
  onGroundClick,
  onPlaceDoor,
  onPlaceWindow,
  onBeginWallEndpointDrag,
  onMoveWallEndpoint,
  onEndWallEndpointDrag,
}: ExhibitionEditorViewportProps) {
  const { camera, gl, scene: threeScene } = useThree();
  const cameraTargetY = scene?.levels.length
    ? (scene.levels[0]!.elevation + scene.levels[scene.levels.length - 1]!.elevation) / 2
    : level.elevation;
  const orbitTarget = useMemo<[number, number, number]>(() => [0, cameraTargetY, 0], [cameraTargetY]);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [groundDragging, setGroundDragging] = useState(false);
  const [groundDrawPreview, setGroundDrawPreview] = useState<{ start: [number, number]; end: [number, number] } | null>(null);
  const [wallSnapPreview, setWallSnapPreview] = useState<[number, number] | null>(null);
  const [placementTarget, setPlacementTarget] = useState<PlacementTarget | null>(null);
  const previewKind = placementPreview?.kind;
  const floorPreview = previewKind === "stair" || previewKind === "decoration";
  const wallPreview = previewKind === "door" || previewKind === "window" || previewKind === "light";

  useEffect(() => {
    const clearPreview = () => setPlacementTarget(null);
    clearPreview();
    const canvas = gl.domElement;
    canvas.addEventListener("pointerleave", clearPreview);
    canvas.addEventListener("pointercancel", clearPreview);
    return () => {
      canvas.removeEventListener("pointerleave", clearPreview);
      canvas.removeEventListener("pointercancel", clearPreview);
    };
  }, [gl, level.id, previewKind]);
  const groundDrawingRef = useRef(false);
  const dragTargetRef = useRef<DragTarget | null>(null);
  const orbitControlsRef = useRef<OrbitControlsHandle | null>(null);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2());
  const groundPlane = useRef(new THREE.Plane());
  const intersection = useRef(new THREE.Vector3());
  const projectedEndpoint = useRef(new THREE.Vector3());
  const cameraPoseInitialized = useRef(false);
  const gizmoPress = useRef(false);
  const unlessGizmoPressed = (select?: (id: string) => void) => select ? (id: string) => { if (!gizmoPress.current) select(id); } : undefined;
  const gizmoDecoration = onDecorationTransform ? scene?.decorations?.find((item) => item.id === selectedDecorationId && item.levelId === level.id) : undefined;
  const gizmoDecorationLevel = scene?.levels.find((item) => item.id === gizmoDecoration?.levelId);

  // A gizmo can miss its mouse up (cancelled pointer, unmount mid-press), so every new press starts unguarded.
  // Capture on the window runs before the gizmo's own pointer-down sets the guard again.
  useEffect(() => {
    const release = () => { gizmoPress.current = false; };
    window.addEventListener("pointerdown", release, true);
    window.addEventListener("pointercancel", release, true);
    return () => {
      window.removeEventListener("pointerdown", release, true);
      window.removeEventListener("pointercancel", release, true);
    };
  }, []);

  const setOrbitControlsRef = useCallback((instance: OrbitControlsHandle | null) => {
    orbitControlsRef.current = instance;
  }, []);

  const saveCameraPose = useCallback(() => {
    const controls = orbitControlsRef.current;
    if (!cameraPoseInitialized.current || !cameraPoseRef || !controls) return;
    cameraPoseRef.current = {
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z],
      levelId: level.id,
    };
  }, [camera, cameraPoseRef, level.id]);

  useEffect(() => {
    const pose = cameraPoseRef?.current;
    const controls = orbitControlsRef.current;
    if (controls) {
      if (pose) {
        camera.position.set(...pose.position);
        if (pose.levelId !== level.id) controls.target.set(0, cameraTargetY, 0);
        else controls.target.set(...pose.target);
        controls.update();
      }
      cameraPoseInitialized.current = true;
      saveCameraPose();
    }
  }, [camera, cameraPoseRef, level.id, cameraTargetY, saveCameraPose, roomTemplateId]);

  const getGroundPoint = useCallback((event: PointerEvent): [number, number] | null => {
    const bounds = gl.domElement.getBoundingClientRect();
    pointer.current.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.current.setFromCamera(pointer.current, camera);
    groundPlane.current.set(new THREE.Vector3(0, 1, 0), -level.elevation);
    const point = raycaster.current.ray.intersectPlane(groundPlane.current, intersection.current);
    return point ? [point.x, point.z] : null;
  }, [camera, gl, level.elevation]);

  const findWallSnapCandidate = useCallback((clientX: number, clientY: number) => {
    const bounds = gl.domElement.getBoundingClientRect();
    if (clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) return null;
    camera.updateMatrixWorld();

    let nearestPoint: [number, number] | null = null;
    let nearestDistance = 18;
    for (const wall of walls) {
      if (wall.levelId !== level.id) continue;
      for (const endpoint of [wall.start, wall.end]) {
        projectedEndpoint.current.set(endpoint[0], level.elevation + 0.12, endpoint[1]).project(camera);
        if (projectedEndpoint.current.z < -1 || projectedEndpoint.current.z > 1) continue;
        const x = bounds.left + (projectedEndpoint.current.x + 1) * bounds.width / 2;
        const y = bounds.top + (1 - projectedEndpoint.current.y) * bounds.height / 2;
        const distance = Math.hypot(clientX - x, clientY - y);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestPoint = endpoint;
        }
      }
    }
    return nearestPoint ? { point: nearestPoint } : null;
  }, [camera, gl, level.elevation, level.id, walls]);

  useEffect(() => {
    if (!rotationPivotPicking || !onRotationPivotPick) return undefined;

    const pickPivot = (event: PointerEvent) => {
      if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey) return;
      const bounds = gl.domElement.getBoundingClientRect();
      pointer.current.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      );
      raycaster.current.setFromCamera(pointer.current, camera);

      const hit = raycaster.current.intersectObjects(threeScene.children, true)[0];
      let point = hit?.point ?? null;
      if (!point && rotationPivotPlanePoint) {
        const normal = camera.getWorldDirection(new THREE.Vector3());
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
          normal,
          new THREE.Vector3(...rotationPivotPlanePoint),
        );
        const planePoint = raycaster.current.ray.intersectPlane(plane, new THREE.Vector3());
        if (planePoint) point = planePoint;
      }
      if (!point) {
        groundPlane.current.set(new THREE.Vector3(0, 1, 0), -level.elevation);
        const groundPoint = raycaster.current.ray.intersectPlane(groundPlane.current, new THREE.Vector3());
        if (groundPoint) point = groundPoint;
      }
      if (!point) return;

      const limit = EDITOR_WORKSPACE_SIZE / 2;
      if (Math.abs(point.x) > limit || Math.abs(point.z) > limit) return;
      onRotationPivotPick([point.x, point.y, point.z]);
    };

    gl.domElement.addEventListener("pointerdown", pickPivot);
    return () => gl.domElement.removeEventListener("pointerdown", pickPivot);
  }, [camera, gl, level.elevation, onRotationPivotPick, rotationPivotPicking, rotationPivotPlanePoint, threeScene]);

  useEffect(() => {
    if (!dragTarget) return undefined;

    const handlePointerMove = (event: PointerEvent) => {
      const point = getGroundPoint(event);
      if (point) onMoveWallEndpoint(dragTarget.wallId, dragTarget.endpoint, point);
    };
    const finishDrag = () => {
      dragTargetRef.current = null;
      setDragTarget(null);
      onEndWallEndpointDrag();
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishDrag, { once: true });
    window.addEventListener("pointercancel", finishDrag, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, [dragTarget, getGroundPoint, onEndWallEndpointDrag, onMoveWallEndpoint]);

  useEffect(() => {
    if (readOnly || tool !== "wall") {
      setWallSnapPreview(null);
      return undefined;
    }
    const handlePointerMove = (event: PointerEvent) => {
      const candidate = event.altKey ? null : findWallSnapCandidate(event.clientX, event.clientY);
      setWallSnapPreview(candidate?.point ?? null);
      if (!groundDragging) return;

      const point = getGroundPoint(event);
      if (!point) return;
      const snappedPoint = clampPointToWorkspace(candidate?.point ?? snapPoint(point));
      setGroundDrawPreview((preview) => preview ? { ...preview, end: snappedPoint } : preview);
    };

    window.addEventListener("pointermove", handlePointerMove);
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [findWallSnapCandidate, getGroundPoint, groundDragging, readOnly, tool]);

  function beginEndpointDrag(wallId: string, endpoint: WallEndpoint) {
    const target = { wallId, endpoint };
    dragTargetRef.current = target;
    setDragTarget(target);
    onBeginWallEndpointDrag(wallId, endpoint);
  }

  function beginGroundDrag(point: [number, number], clientX: number, clientY: number) {
    const drawingWall = !readOnly && tool === "wall";
    const candidate = drawingWall ? findWallSnapCandidate(clientX, clientY) : null;
    const snappedPoint = clampPointToWorkspace(candidate?.point ?? snapPoint(point));
    groundDrawingRef.current = onGroundPointerDown(drawingWall ? snappedPoint : point);
    setGroundDragging(groundDrawingRef.current);
    setGroundDrawPreview(groundDrawingRef.current ? { start: snappedPoint, end: snappedPoint } : null);
    setWallSnapPreview(candidate?.point ?? null);
  }

  function finishGroundDrag(point: [number, number], clientX: number, clientY: number) {
    const drawing = groundDrawingRef.current;
    groundDrawingRef.current = false;
    setGroundDragging(false);
    setGroundDrawPreview(null);
    if (drawing) {
      const candidate = tool === "wall" && !readOnly ? findWallSnapCandidate(clientX, clientY) : null;
      onGroundPointerUp(clampPointToWorkspace(candidate?.point ?? snapPoint(point)));
    }
  }

  function cancelGroundDrag() {
    const drawing = groundDrawingRef.current;
    groundDrawingRef.current = false;
    setGroundDragging(false);
    setGroundDrawPreview(null);
    if (drawing) onGroundPointerCancel();
  }

  return (
    <>
      <group onClick={onDeselect && !groundPlacementEnabled && !rotationPivotPicking ? (event) => { if (event.button === 0 && !event.altKey && event.delta <= 2) onDeselect(); } : undefined}>
      <ExhibitionSceneRenderer
        level={level}
        levels={scene?.levels}
        activeLevelId={level.id}
        walls={scene ? [...scene.walls, ...walls.filter((wall) => placementOnlyWallIds.includes(wall.id))] : walls}
        placementOnlyWallIds={placementOnlyWallIds}
        doors={scene?.doors ?? doors}
        windows={scene?.windows ?? windows}
        stairs={scene?.stairs ?? stairs}
        templateId={roomTemplateId}
        style={style}
        roofLoops={roofLoops}
        showCeilings={showCeilings}
        selectedWallId={readOnly ? null : selectedWallId}
        wallDrawingEnabled={!readOnly && tool === "wall"}
        onSelectStructure={!readOnly && !rotationPivotPicking ? onSelectStructure : undefined}
        onSelectWall={readOnly || tool === "door" || tool === "window" || rotationPivotPicking ? undefined : onSelectWall}
        onPaintWallpaper={onPaintWallpaper}
        onWallPointerMove={wallPreview ? (event, wall) => {
          setPlacementTarget(event.altKey || event.buttons ? null : { kind: "wall", wallId: wall.id, point: [event.point.x, event.point.y, event.point.z] });
        } : onWallPointerMove}
        onWallPointerOut={wallPreview ? (wall) => setPlacementTarget((target) => target?.kind === "wall" && target.wallId === wall.id ? null : target) : undefined}
        onWallPointerDown={onWallPointerDown ?? (readOnly ? undefined : tool === "door" ? onPlaceDoor : tool === "window" ? onPlaceWindow : undefined)}
        onBeginWallEndpointDrag={readOnly ? undefined : beginEndpointDrag}
      />
      </group>
      <PlacedLights lights={scene?.lights?.filter((light) => !showLightMarkers || light.id !== selectedLightId)} levels={scene?.levels} editor={showLightMarkers} onSelect={unlessGizmoPressed(onSelectLight)} />
      {showLightMarkers && selectedLightId && onLightTransform ? (() => { const light = scene?.lights?.find((item) => item.id === selectedLightId); const lightLevel = scene?.levels.find((item) => item.id === light?.levelId); return light && lightLevel ? <LightTransformGizmo key={light.id} light={light} level={lightLevel} press={gizmoPress} onCommit={onLightTransform} /> : null; })() : null}
      <EditorDecorations decorations={scene?.decorations?.filter((item) => !gizmoDecorationLevel || item.id !== gizmoDecoration?.id)} levels={scene?.levels} selectableLevelId={level.id} onSelect={unlessGizmoPressed(onSelectDecoration)} />
      {gizmoDecoration && gizmoDecorationLevel && onDecorationTransform ? <DecorationTransformGizmo key={gizmoDecoration.id} decoration={gizmoDecoration} level={gizmoDecorationLevel} mode={decorationTransformMode} press={gizmoPress} onSelect={unlessGizmoPressed(onSelectDecoration)} onCommit={onDecorationTransform} /> : null}
      {showWorkspaceGrid ? <><Grid
        args={[EDITOR_WORKSPACE_SIZE, EDITOR_WORKSPACE_SIZE]}
        position={[0, level.elevation, 0]}
        cellSize={1}
        sectionSize={5}
        cellColor="#6f93c0"
        sectionColor="#91b8de"
        cellThickness={0.8}
        sectionThickness={1.25}
        side={THREE.DoubleSide}
        fadeDistance={EDITOR_WORKSPACE_SIZE * 3}
        fadeStrength={0.7}
      />
      <WorkspaceBoundary elevation={level.elevation} /></> : null}
      {placementPreview && placementTarget && scene ? <PropBoundary><Suspense fallback={null}>
        <PlacementPreview tool={placementPreview} target={placementTarget} scene={scene} level={level} walls={walls} />
      </Suspense></PropBoundary> : null}
      <Ground
        onHover={floorPreview ? (point) => setPlacementTarget({ kind: "floor", point }) : undefined}
        onHoverEnd={floorPreview ? () => setPlacementTarget(null) : undefined}
        onDeselect={!groundPlacementEnabled && !rotationPivotPicking ? onDeselect : undefined}
        onPlace={groundPlacementEnabled ? onGroundClick : undefined}
        elevation={level.elevation}
        onPointerDown={readOnly && !groundPlacementEnabled ? () => undefined : beginGroundDrag}
        onPointerUp={readOnly && !groundPlacementEnabled ? () => undefined : finishGroundDrag}
        onPointerCancel={readOnly && !groundPlacementEnabled ? () => undefined : cancelGroundDrag}
      />
      {!readOnly && selectedStructure && wallTransformMode ? <StructureTransformGizmo key={`${selectedStructure.kind}:${selectedStructure.id}`} selected={selectedStructure} walls={walls} doors={doors} windows={windows ?? []} stairs={stairs ?? []} elevation={level.elevation} mode={wallTransformMode} onWallCommit={onWallTransformCommit} onOpeningMove={onOpeningMove} onStairTransform={onStairTransform} onBeginTransform={onBeginTransform} onEndTransform={onEndTransform} /> : null}
      {!readOnly && selectedWallId && wallTransformMode && onWallTransformCommit ? (() => {
        const wall = walls.find((wall) => wall.id === selectedWallId);
        return wall ? <WallTransformGizmo key={wall.id} wall={wall} elevation={level.elevation} mode={wallTransformMode} onCommit={onWallTransformCommit} onBegin={onBeginTransform} onEnd={onEndTransform} /> : null;
      })() : null}
      <GuidedPointMarkers points={guidedPoints} elevation={level.elevation} onSelectPoint={onSelectGuidedPoint} />
      {guidedCameraPoint && guidedCameraRotationRef ? <GuidedCameraGizmo point={guidedCameraPoint} elevation={level.elevation} rotationRef={guidedCameraRotationRef} onCommit={onGuidedCameraRotationCommit} mode={guidedCameraMode} onHeightPreview={onGuidedCameraHeightPreview} onMoveCommit={onGuidedCameraMoveCommit} /> : null}
      {groundDrawPreview ? <WallDrawPreview start={groundDrawPreview.start} end={groundDrawPreview.end} baseY={level.elevation} /> : null}
      {wallSnapPreview && tool === "wall" && !readOnly ? <WallSnapMarker point={wallSnapPreview} elevation={level.elevation} /> : null}
      {!readOnly && selectedWallId ? (() => {
        const selectedWall = walls.find((wall) => wall.id === selectedWallId);
        return selectedWall ? <DimensionOverlay wall={selectedWall} baseY={level.elevation} /> : null;
      })() : null}
      <KeyboardCameraControls controlsRef={orbitControlsRef} disabled={Boolean(dragTarget) || groundDragging} />
      <OrbitControls
        ref={setOrbitControlsRef}
        onChange={saveCameraPose}
        enableDamping
        enablePan
        enableZoom
        rotateSpeed={0.5}
        enabled={!dragTarget && !groundDragging}
        makeDefault
        mouseButtons={{ MIDDLE: THREE.MOUSE.PAN }}
        target={orbitTarget}
        minDistance={minCameraDistance}
        maxDistance={160}
      />
    </>
  );
}

/** Keep the editing renderer sized to its full canvas. */
export function FullViewport() {
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  useEffect(() => {
    gl.setViewport(0, 0, size.width, size.height);
    gl.setScissor(0, 0, size.width, size.height);
    gl.setScissorTest(false);
  }, [gl, size]);
  return null;
}

export function ExhibitionEditorViewport({ sceneContent, guidedCameraPoint, ...props }: ExhibitionEditorViewportProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  useEffect(() => {
    if (!canvas) return;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    return () => canvas.removeEventListener("webglcontextlost", handleContextLost);
  }, [canvas]);
  const cameraMode = props.guidedCameraMode ?? "translate";
  const { onGuidedCameraModeChange, onDeselectGuidedPoint } = props;
  const cameraRotationRef = useRef({ pointId: "", yaw: 0, pitch: 0, roll: 0, height: DEFAULT_GUIDED_CAMERA_HEIGHT, position: [0, 0] as [number, number] });
  const { id: pointId, yaw, pitch, roll, height } = guidedCameraPoint ?? {};
  const pointX = guidedCameraPoint?.position[0];
  const pointZ = guidedCameraPoint?.position[1];
  useEffect(() => {
    if (pointId !== undefined && yaw !== undefined && pitch !== undefined && roll !== undefined && height !== undefined && pointX !== undefined && pointZ !== undefined) {
      cameraRotationRef.current = { pointId, yaw, pitch, roll, height, position: [pointX, pointZ] };
    }
  }, [pointId, yaw, pitch, roll, height, pointX, pointZ]);

  useEffect(() => {
    if (!guidedCameraPoint || contextLost) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable)) return;
      if (event.key === "Escape") onDeselectGuidedPoint?.();
      if (!guidedCameraPoint || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "w" || key === "e") {
        event.preventDefault();
        event.stopPropagation();
        onGuidedCameraModeChange?.(key === "w" ? "translate" : "rotate");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [guidedCameraPoint, contextLost, onGuidedCameraModeChange, onDeselectGuidedPoint]);

  if (contextLost) return <WebGLRecoveryMessage />;

  return (
    <EditorWebGLBoundary>
      <div
        className="relative h-full w-full"
        tabIndex={-1}
        onPointerDown={(event) => { if (event.target instanceof HTMLCanvasElement) event.currentTarget.focus({ preventScroll: true }); }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) props.onDeselectGuidedPoint?.(); }}

      >
        <Canvas
          onPointerMissed={(event) => {
            if (event.button === 0 && !event.altKey && !props.groundPlacementEnabled && !props.rotationPivotPicking) props.onDeselect?.();
          }}
          onCreated={({ gl }) => setCanvas(gl.domElement)}
          dpr={1}
          gl={{ antialias: false, powerPreference: "low-power" }}
          camera={{ position: [56, 40, 56], fov: 48, near: 0.1, far: 240 }}
        >
          <ExhibitionEditorScene {...props} guidedCameraPoint={guidedCameraPoint} guidedCameraRotationRef={cameraRotationRef} guidedCameraMode={cameraMode} />
          {sceneContent}
          <FullViewport />
        </Canvas>
        {guidedCameraPoint ? (
          <div className="pointer-events-none absolute left-4 top-4 z-30 w-[300px] overflow-hidden rounded-xl border border-slate-300 text-slate-800 shadow-xl">
            <div className="flex h-10 items-center justify-between border-b border-slate-200 bg-white/95 px-3 text-sm font-semibold">
              <span>Point view</span>
              <span className="max-w-44 truncate text-xs font-normal text-slate-500">{guidedCameraPoint.title}</span>
            </div>
            <div className="h-40 bg-slate-900">
              <EditorWebGLBoundary>
                <Canvas dpr={1} gl={{ antialias: false, powerPreference: "low-power" }}>
                  <GuidedCameraPreview
                    point={guidedCameraPoint}
                    level={props.level}
                    scene={props.scene}
                    walls={props.walls}
                    placementOnlyWallIds={props.placementOnlyWallIds}
                    doors={props.doors}
                    windows={props.windows}
                    stairs={props.stairs}
                    roomTemplateId={props.roomTemplateId}
                    style={props.style}
                    roofLoops={props.roofLoops}
                    rotationRef={cameraRotationRef}
                    sceneContent={sceneContent}
                  />
                </Canvas>
              </EditorWebGLBoundary>
            </div>
            <div className="pointer-events-auto flex items-center bg-white/95 px-3 py-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={cameraMode === "rotate"} onChange={(event) => props.onGuidedCameraModeChange?.(event.target.checked ? "rotate" : "translate")} />
                Rotate camera
              </label>
            </div>
            <div className="bg-white/95 px-3 pb-2 text-[11px] text-slate-600">{cameraMode === "translate" ? "Drag the X, Y or Z arrow to move the camera." : "Drag the X, Y or Z ring to rotate the camera freely."} W: Move · E: Rotate</div>
          </div>
        ) : null}
      </div>
    </EditorWebGLBoundary>
  );
}

function WebGLRecoveryMessage() {
  return <div role="alert" className="flex h-full min-h-48 flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-white">
    <p className="text-sm">The browser lost the 3D graphics context. Reload to restore the preview.</p>
    <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-900">Reload preview</button>
  </div>;
}

class EditorWebGLBoundary extends Component<{ children: ReactNode }, { error: unknown | null }> {
  state: { error: unknown | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    if (!(error instanceof Error) || !/WebGL.*(?:context|create)|context.*(?:lost|create)/i.test(error.message)) {
      throw error;
    }
  }

  render() {
    if (this.state.error) {
      return <WebGLRecoveryMessage />;
    }
    return this.props.children;
  }
}
