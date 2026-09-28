"use client";

import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Billboard, Grid, Html, Line, OrbitControls, Text } from "@react-three/drei";
import * as THREE from "three";
import type { ExhibitionSceneDocument, ExhibitionSceneDoor, ExhibitionSceneLevel, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWall, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { ExhibitionSceneRenderer } from "@/components/spatial/ExhibitionSceneRenderer";
import type { DerivedRoofLoop } from "@/components/spatial/roof-geometry";
import type { EditorCameraPose, EditorTool, WallEndpoint } from "./editor-state";
import { clampPointToWorkspace, EDITOR_WORKSPACE_SIZE, snapPoint } from "./editor-state";
import { getWallMeshTransform } from "@/components/spatial/wall-geometry";
import { KeyboardCameraControls, type OrbitControlsHandle } from "./KeyboardCameraControls";

interface ExhibitionEditorV2ViewportProps {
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
  guidedPoints?: { id: string; title: string; order: number; position: [number, number]; selected?: boolean }[];
  selectedWallId: string | null;
  onSelectWall: (wallId: string) => void;
  onPaintWallpaper?: (wallId: string) => void;
  onGroundPointerDown: (point: [number, number]) => boolean;
  onGroundPointerUp: (point: [number, number]) => void;
  onGroundPointerCancel: () => void;
  onPlaceDoor?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onPlaceWindow?: (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
  onBeginWallEndpointDrag: (wallId: string, endpoint: WallEndpoint) => void;
  onMoveWallEndpoint: (wallId: string, endpoint: WallEndpoint, point: [number, number]) => void;
  onEndWallEndpointDrag: () => void;
}

type PointerCaptureTarget = EventTarget & {
  setPointerCapture: (pointerId: number) => void;
  releasePointerCapture: (pointerId: number) => void;
};

function getPointerCaptureTarget(target: EventTarget | null) {
  if (!target || typeof (target as PointerCaptureTarget).setPointerCapture !== "function") return null;
  return target as PointerCaptureTarget;
}

function Ground({
  elevation,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
}: {
  elevation: number;
  onPointerDown: (point: [number, number]) => void;
  onPointerUp: (point: [number, number]) => void;
  onPointerCancel: () => void;
}) {
  const activePointerId = useRef<number | null>(null);

  function releasePointer(event: { pointerId: number; target: EventTarget | null }) {
    if (activePointerId.current !== event.pointerId) return false;
    getPointerCaptureTarget(event.target)?.releasePointerCapture(event.pointerId);
    activePointerId.current = null;
    return true;
  }

  return (
    <mesh
      position={[0, elevation - 0.02, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        activePointerId.current = event.pointerId;
        getPointerCaptureTarget(event.target)?.setPointerCapture(event.pointerId);
        onPointerDown([event.point.x, event.point.z]);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (!releasePointer(event)) return;
        onPointerUp([event.point.x, event.point.z]);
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

function GuidedPointMarkers({ points, elevation }: { points: NonNullable<ExhibitionEditorV2ViewportProps["guidedPoints"]>; elevation: number }) {
  return points.map((point) => (
    <group key={point.id} position={[point.position[0], elevation + 0.08, point.position[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.28, 24]} />
        <meshBasicMaterial color={point.selected ? "#0284c7" : "#ffffff"} depthTest={false} />
      </mesh>
      <Html center position={[0, 0.08, 0]} distanceFactor={12}>
        <div className="pointer-events-none flex flex-col items-center">
          <div className={`grid size-6 place-items-center rounded-full border-2 text-xs font-semibold shadow ${point.selected ? "border-sky-700 bg-sky-500 text-white" : "border-sky-500 bg-white text-sky-700"}`}>
            {point.order}
          </div>
          <div className="mt-1 whitespace-nowrap rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-white">
            {point.title}
          </div>
        </div>
      </Html>
    </group>
  ));
}

function DimensionLabel({ position, value }: { position: [number, number, number]; value: string }) {
  return (
    <Billboard position={position}>
      <mesh renderOrder={20}>
        <planeGeometry args={[Math.max(0.9, value.length * 0.2), 0.48]} />
        <meshBasicMaterial color="#0f172a" transparent opacity={0.9} depthTest={false} depthWrite={false} />
      </mesh>
      <Text fontSize={0.32} color="#ffffff" anchorX="center" anchorY="middle" renderOrder={21}>
        {value}
      </Text>
    </Billboard>
  );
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
      <Line points={[wallStart, wallEnd]} color="#1da1ff" lineWidth={4} depthTest={false} />
      <Line points={[startCapA, startCapB]} color="#ffffff" lineWidth={3} depthTest={false} />
      <Line points={[endCapA, endCapB]} color="#ffffff" lineWidth={3} depthTest={false} />
      <Line points={[dimensionStart, dimensionEnd]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <Line points={[dimensionStartA, dimensionStartB]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <Line points={[dimensionEndA, dimensionEndB]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <DimensionLabel position={labelPosition} value={`${length.toFixed(1)} m`} />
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
  const labelPosition: [number, number, number] = [(dimensionStart[0] + dimensionEnd[0]) / 2, y + 0.04, (dimensionStart[2] + dimensionEnd[2]) / 2];

  return (
    <group renderOrder={10}>
      <Line points={[dimensionStart, dimensionEnd]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <Line points={[startTickA, startTickB]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <Line points={[endTickA, endTickB]} color="#ffffff" lineWidth={2.5} depthTest={false} />
      <DimensionLabel position={labelPosition} value={`${length.toFixed(1)} m`} />
    </group>
  );
}

interface DragTarget {
  wallId: string;
  endpoint: WallEndpoint;
}

function ExhibitionEditorScene({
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
  guidedPoints = [],
  selectedWallId,
  onSelectWall,
  onPaintWallpaper,
  onGroundPointerDown,
  onGroundPointerUp,
  onGroundPointerCancel,
  onPlaceDoor,
  onPlaceWindow,
  onBeginWallEndpointDrag,
  onMoveWallEndpoint,
  onEndWallEndpointDrag,
}: ExhibitionEditorV2ViewportProps) {
  const { camera, gl, scene: threeScene } = useThree();
  const cameraTargetY = scene?.levels.length
    ? (scene.levels[0]!.elevation + scene.levels[scene.levels.length - 1]!.elevation) / 2
    : level.elevation;
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [groundDragging, setGroundDragging] = useState(false);
  const [groundDrawPreview, setGroundDrawPreview] = useState<{ start: [number, number]; end: [number, number] } | null>(null);
  const groundDrawingRef = useRef(false);
  const dragTargetRef = useRef<DragTarget | null>(null);
  const orbitControlsRef = useRef<OrbitControlsHandle | null>(null);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2());
  const groundPlane = useRef(new THREE.Plane());
  const intersection = useRef(new THREE.Vector3());
  const cameraPoseInitialized = useRef(false);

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
  }, [camera, cameraPoseRef, level.id, cameraTargetY, saveCameraPose]);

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
    if (!groundDragging) return undefined;

    const handlePointerMove = (event: PointerEvent) => {
      const point = getGroundPoint(event);
      if (!point) return;
      const snappedPoint = clampPointToWorkspace(snapPoint(point));
      setGroundDrawPreview((preview) => preview ? { ...preview, end: snappedPoint } : preview);
    };

    window.addEventListener("pointermove", handlePointerMove);
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [getGroundPoint, groundDragging]);

  function beginEndpointDrag(wallId: string, endpoint: WallEndpoint) {
    const target = { wallId, endpoint };
    dragTargetRef.current = target;
    setDragTarget(target);
    onBeginWallEndpointDrag(wallId, endpoint);
  }

  function beginGroundDrag(point: [number, number]) {
    const snappedPoint = clampPointToWorkspace(snapPoint(point));
    groundDrawingRef.current = onGroundPointerDown(point);
    setGroundDragging(groundDrawingRef.current);
    setGroundDrawPreview(groundDrawingRef.current ? { start: snappedPoint, end: snappedPoint } : null);
  }

  function finishGroundDrag(point: [number, number]) {
    const drawing = groundDrawingRef.current;
    groundDrawingRef.current = false;
    setGroundDragging(false);
    setGroundDrawPreview(null);
    if (drawing) onGroundPointerUp(point);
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
        onSelectWall={readOnly || tool === "door" || rotationPivotPicking ? undefined : onSelectWall}
        onPaintWallpaper={onPaintWallpaper}
        onWallPointerMove={onWallPointerMove}
        onWallPointerDown={onWallPointerDown ?? (readOnly ? undefined : tool === "door" ? onPlaceDoor : tool === "window" ? onPlaceWindow : undefined)}
        onBeginWallEndpointDrag={readOnly ? undefined : beginEndpointDrag}
      />
      <Grid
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
      <WorkspaceBoundary elevation={level.elevation} />
      <Ground
        elevation={level.elevation}
        onPointerDown={readOnly && !groundPlacementEnabled ? () => undefined : beginGroundDrag}
        onPointerUp={readOnly && !groundPlacementEnabled ? () => undefined : finishGroundDrag}
        onPointerCancel={readOnly && !groundPlacementEnabled ? () => undefined : cancelGroundDrag}
      />
      <GuidedPointMarkers points={guidedPoints} elevation={level.elevation} />
      {groundDrawPreview ? <WallDrawPreview start={groundDrawPreview.start} end={groundDrawPreview.end} baseY={level.elevation} /> : null}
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
        enabled={!dragTarget && !groundDragging}
        makeDefault
        mouseButtons={{ MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }}
        target={[0, cameraTargetY, 0]}
        minDistance={4}
        maxDistance={160}
      />
    </>
  );
}

export function ExhibitionEditorV2Viewport({ sceneContent, ...props }: ExhibitionEditorV2ViewportProps) {
  return (
    <EditorWebGLBoundary>
      <Canvas
        dpr={1}
        gl={{ antialias: false, powerPreference: "low-power" }}
        camera={{ position: [56, 40, 56], fov: 48, near: 0.1, far: 240 }}
      >
        <ExhibitionEditorScene {...props} />
        {sceneContent}
      </Canvas>
    </EditorWebGLBoundary>
  );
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
      return (
        <div role="alert" className="flex h-full min-h-48 flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-white">
          <p className="text-sm">The 3D preview could not start because the browser graphics context was lost.</p>
          <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-900">
            Reload preview
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
