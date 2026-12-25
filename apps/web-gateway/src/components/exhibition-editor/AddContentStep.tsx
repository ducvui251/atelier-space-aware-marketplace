"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import * as THREE from "three";
import { TransformControls } from "@react-three/drei";
import { Check, Maximize2, Minimize2, Plus, Trash2 } from "lucide-react";
import { IMAGE_UPLOAD_ALLOWED_MIME_TYPES, type Artwork, type ExhibitionPlacement, type ExhibitionSceneDocument, type ExhibitionSceneImagePlacement, type ExhibitionSceneLevel, type ExhibitionSceneStyle, type ExhibitionSceneWall, type SceneWall } from "@atelier/contracts";
import type { ThreeEvent } from "@react-three/fiber";
import { apiFetch, ApiError } from "@/lib/client/api";
import { useApiResource } from "@/lib/client/hooks";
import { exhibitionArtworksUrl } from "@/lib/exhibition-artworks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getGalleryArtworkSlot, gallerySlotTransform, GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import { ArtworkMesh } from "@/components/spatial/ArtworkMesh";
import type { DerivedRoofLoop } from "@/components/spatial/roof-geometry";
import { clampArtworkHeight, wallPlacementAtPoint, wallInwardNormal, wallLength, wallTransformFor, type WallPlacementTransform } from "./wall-placement-geometry";
import { ExhibitionEditorStepLayout } from "./ExhibitionEditorStepLayout";
import { ExhibitionEditorViewport } from "./ExhibitionEditorViewport";
import type { EditorCameraPose } from "./editor-state";

/**
 * Placement wall IDs are opaque strings in CreateExhibitionPlacementRequestSchema.
 * The transform is derived from each scene wall's endpoints, so custom Define
 * Space walls and the legacy four-wall templates use the same placement path.
 */
type FrameStyle = "dark-wood" | "light-wood" | "black" | "white";
const FRAME_STYLES: Array<{ id: FrameStyle; label: string; color: string }> = [
  { id: "dark-wood", label: "Dark wood", color: "#3b2a1a" },
  { id: "light-wood", label: "Light oak", color: "#c9a873" },
  { id: "black", label: "Black", color: "#1a1a1a" },
  { id: "white", label: "White", color: "#f2f0ea" },
];

interface UploadedImage {
  id: string;
  name: string;
  imageUrl: string;
  widthMeters: number;
  heightMeters: number;
}

interface UploadedImagePlacement {
  id: string;
  image: UploadedImage;
  wallId: string;
  transform: WallPlacementTransform & { rotationX: number; rotationZ: number };
}

function fromSceneImagePlacement(placement: ExhibitionSceneImagePlacement): UploadedImagePlacement {
  return {
    id: placement.id,
    image: {
      id: placement.id,
      name: placement.name,
      imageUrl: placement.imageUrl,
      widthMeters: placement.widthMeters,
      heightMeters: placement.heightMeters,
    },
    wallId: placement.wallId,
    transform: {
      positionX: placement.positionX,
      positionY: placement.positionY,
      positionZ: placement.positionZ,
      rotationX: placement.rotationX ?? 0,
      rotationY: placement.rotationY,
      rotationZ: placement.rotationZ ?? 0,
    },
  };
}

export function toSceneImagePlacement(placement: UploadedImagePlacement): ExhibitionSceneImagePlacement {
  return {
    id: placement.id,
    name: placement.image.name,
    imageUrl: placement.image.imageUrl,
    widthMeters: placement.image.widthMeters,
    heightMeters: placement.image.heightMeters,
    wallId: placement.wallId,
    positionX: placement.transform.positionX,
    positionY: placement.transform.positionY,
    positionZ: placement.transform.positionZ,
    rotationX: placement.transform.rotationX,
    rotationY: placement.transform.rotationY,
    rotationZ: placement.transform.rotationZ,
  };
}

/** A premade slot's transform carries its own X/Z rotation; the server rejects any other value. */
export function artworkPlacementRequest(artworkId: string, placement: PendingImagePlacement, order: number) {
  return {
    artworkId,
    ...placement,
    rotationX: placement.rotationX ?? 0,
    rotationZ: placement.rotationZ ?? 0,
    scale: 1,
    frameStyle: "dark-wood",
    order,
  };
}

const OVERLAP_ERROR = "This artwork overlaps another work on the wall. Choose a clear spot.";

interface ArtworkFootprint extends WallPlacementTransform {
  id?: string;
  wallId?: string | null;
  rotationX?: number;
  rotationZ?: number;
  width: number;
  height: number;
}

/** Project the framed artwork onto the wall, preserving its rotation and scale. */
function projectArtwork(wall: SceneWall, artwork: ArtworkFootprint) {
  const length = wallLength(wall);
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dz = (wall.end[1] - wall.start[1]) / length;
  const rotation = new THREE.Euler(
    THREE.MathUtils.degToRad(artwork.rotationX ?? 0),
    THREE.MathUtils.degToRad(artwork.rotationY),
    THREE.MathUtils.degToRad(artwork.rotationZ ?? 0),
  );
  const frameBorder = 0.05;
  const halfSizes = [(artwork.width + frameBorder) / 2, (artwork.height + frameBorder) / 2, 0.02];
  const edges = halfSizes.map((halfSize, axis) => {
    const vector = new THREE.Vector3().setComponent(axis, halfSize).applyEuler(rotation);
    return new THREE.Vector2(vector.x * dx + vector.z * dz, vector.y);
  });
  const center = new THREE.Vector2(
    (artwork.positionX - wall.start[0]) * dx + (artwork.positionZ - wall.start[1]) * dz,
    artwork.positionY,
  );
  return { center, edges };
}

export function artworkFootprintsOverlap(wall: SceneWall, first: ArtworkFootprint, second: ArtworkFootprint) {
  if (wallLength(wall) <= 0) return false;
  const a = projectArtwork(wall, first);
  const b = projectArtwork(wall, second);
  const distance = a.center.clone().sub(b.center);
  // A projected box's edge normals are its possible separating axes.
  return [...a.edges, ...b.edges].filter((edge) => edge.lengthSq() > 1e-12).every((edge) => {
    const normal = new THREE.Vector2(-edge.y, edge.x).normalize();
    const radius = [...a.edges, ...b.edges].reduce((sum, vector) => sum + Math.abs(vector.dot(normal)), 0);
    return Math.abs(distance.dot(normal)) < radius - 1e-6;
  });
}

interface PendingImagePlacement extends WallPlacementTransform {
  wallId: string;
  rotationX?: number;
  rotationZ?: number;
}

type WallPointerHandler = (event: ThreeEvent<PointerEvent>, wall: SceneWall) => void;
type TransformField = "positionX" | "positionY" | "positionZ" | "scale";
const TRANSFORM_FIELDS: Array<{ name: TransformField; label: string; min: number; max: number; step: number }> = [
  { name: "positionX", label: "X (m)", min: -25, max: 25, step: 0.05 },
  { name: "positionY", label: "Y (m)", min: -25, max: 25, step: 0.05 },
  { name: "positionZ", label: "Z (m)", min: -25, max: 25, step: 0.05 },
  { name: "scale", label: "Scale", min: 0.1, max: 5, step: 0.05 },
];

type TransformPoint = [number, number, number];

function artworkTransformAt(position: TransformPoint, rotation: TransformPoint, elevation: number) {
  return {
    positionX: position[0],
    positionY: position[1] - elevation,
    positionZ: position[2],
    rotationX: THREE.MathUtils.radToDeg(rotation[0]),
    rotationY: THREE.MathUtils.radToDeg(rotation[1]),
    rotationZ: THREE.MathUtils.radToDeg(rotation[2]),
  };
}

function ArtworkTransformGizmo({
  position,
  rotation,
  pivotPosition,
  mode,
  widthMeters,
  heightMeters,
  imageUrl,
  frameColor,
  placementConflict,
  onSelect,
  onTransformPreview,
  onPreviewEnd,
  onTransformChange,
}: {
  position: [number, number, number];
  rotation: [number, number, number];
  pivotPosition: [number, number, number];
  mode: "translate" | "rotate";
  widthMeters: number;
  heightMeters: number;
  imageUrl: string;
  frameColor: string;
  placementConflict: boolean;
  onSelect: () => void;
  onTransformPreview: (position: TransformPoint, rotation: TransformPoint) => void;
  onPreviewEnd: () => void;
  onTransformChange: (position: [number, number, number], rotation: [number, number, number]) => boolean;
}) {
  const pivotRef = useRef<THREE.Group>(null!);
  const artworkRef = useRef<THREE.Group>(null);
  const changed = useRef(false);
  const dragging = useRef(false);

  function previewTransform() {
    const artwork = artworkRef.current;
    if (!dragging.current || !artwork) return;
    changed.current = true;
    const position = artwork.getWorldPosition(new THREE.Vector3());
    const rotation = new THREE.Euler().setFromQuaternion(artwork.getWorldQuaternion(new THREE.Quaternion()), "XYZ");
    onTransformPreview([position.x, position.y, position.z], [rotation.x, rotation.y, rotation.z]);
  }

  function commitRotation() {
    const pivot = pivotRef.current;
    const artwork = artworkRef.current;
    if (!pivot || !artwork || !changed.current) return;
    changed.current = false;

    pivot.updateWorldMatrix(true, true);
    const worldPosition = artwork.getWorldPosition(new THREE.Vector3());
    const worldQuaternion = artwork.getWorldQuaternion(new THREE.Quaternion());
    pivot.rotation.set(0, 0, 0);
    pivot.updateWorldMatrix(true, true);
    artwork.position.copy(pivot.worldToLocal(worldPosition.clone()));
    artwork.quaternion.copy(pivot.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(worldQuaternion));
    artwork.updateMatrixWorld(true);

    const euler = new THREE.Euler().setFromQuaternion(artwork.quaternion, "XYZ");
    const accepted = onTransformChange(
      [worldPosition.x, worldPosition.y, worldPosition.z],
      [euler.x, euler.y, euler.z],
    );
    if (!accepted) {
      pivot.position.set(...pivotPosition);
      artwork.position.set(position[0] - pivotPosition[0], position[1] - pivotPosition[1], position[2] - pivotPosition[2]);
      artwork.rotation.set(...rotation);
    }
  }

  return (
    <TransformControls
      object={pivotRef}
      mode={mode}
      space="world"
      showX
      showY
      showZ
      rotationSnap={Math.PI / 180}
      size={0.8}
      onMouseDown={() => { changed.current = false; dragging.current = true; }}
      onObjectChange={previewTransform}
      onMouseUp={() => {
        dragging.current = false;
        commitRotation();
        onPreviewEnd();
      }}
    >
      <group ref={pivotRef} position={pivotPosition}>
        <group ref={artworkRef} position={[
          position[0] - pivotPosition[0],
          position[1] - pivotPosition[1],
          position[2] - pivotPosition[2],
        ]} rotation={rotation}>
          <ArtworkMesh
            position={[0, 0, 0]}
            rotation={[0, 0, 0]}
            widthMeters={widthMeters}
            heightMeters={heightMeters}
            imageUrl={imageUrl}
            frameColor={frameColor}
            placementConflict={placementConflict}
            selected
            onSelect={onSelect}
          />
        </group>
      </group>
    </TransformControls>
  );
}

export function frameColorFor(frameStyle?: string) {
  return FRAME_STYLES.find((style) => style.id === frameStyle)?.color ?? "#2a2622";
}

function readImageAspectRatio(url: string) {
  return new Promise<number>((resolve) => {
    const image = new window.Image();
    image.onload = () => resolve(image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1);
    image.onerror = () => resolve(1);
    image.src = url;
  });
}

function imageSizeMeters(aspectRatio: number) {
  const widthMeters = aspectRatio >= 1 ? 1.5 : Math.max(0.45, 1.5 * aspectRatio);
  return { widthMeters, heightMeters: widthMeters / Math.max(aspectRatio, 0.01) };
}

function readError(error: unknown) {
  return error instanceof ApiError ? error.message : "Could not save changes. Please retry.";
}

function verificationBadge(artwork: Artwork) {
  if (artwork.verificationStatus === "verified") return <Badge variant="success">Verified</Badge>;
  if (artwork.verificationStatus === "rejected") return <Badge variant="destructive">Rejected</Badge>;
  return <Badge variant="warning">Pending review</Badge>;
}

export function AddContentStep({
  previewMode = false,
  workflowNavigation,
  exhibitionId,
  cameraPoseRef,
  roomTemplateId,
  level,
  walls,
  placementOnlyWallIds = [],
  roofLoops,
  style,
  scene,
  imagePlacements,
  onImagePlacementsChange,
  onSaveScene,
  contentKind,
  initialArtworks,
  initialPlacements,
  initialSelection,
}: {
  previewMode?: boolean;
  workflowNavigation: ReactNode;
  /** "ai" offers only AI works; anything else offers none of them. */
  contentKind?: "regular" | "ai";
  /** What the editor already loaded: shown at once, then replaced by this step's own fetch. */
  initialArtworks?: Artwork[];
  initialPlacements?: ExhibitionPlacement[];
  initialSelection?: { id: string; kind: "catalog" | "upload" } | null;
  exhibitionId: string;
  cameraPoseRef?: { current: EditorCameraPose | null };
  roomTemplateId: string;
  level: ExhibitionSceneLevel;
  walls: ExhibitionSceneWall[];
  placementOnlyWallIds?: string[];
  roofLoops: DerivedRoofLoop[];
  style?: ExhibitionSceneStyle;
  scene: ExhibitionSceneDocument;
  imagePlacements?: ExhibitionSceneImagePlacement[];
  onImagePlacementsChange: (imagePlacements: ExhibitionSceneImagePlacement[]) => void;
  onSaveScene: (scene: ExhibitionSceneDocument) => Promise<boolean>;
}) {
  const hasWalls = walls.length > 0;
  const [search, setSearch] = useState("");
  const artworksPath = exhibitionArtworksUrl(contentKind, search.trim() ? { q: search.trim() } : {});
  // Two separate fetches on purpose: `artworksResource` is the search-filtered
  // browse list in the sidebar, while `allArtworksResource` (never filtered)
  // resolves title/image/dimensions for whatever is already placed — so
  // typing in the search box can't make already-placed frames vanish from
  // the 3D preview just because they don't match the current query.
  const artworksResource = useApiResource<{ items: Artwork[]; total: number }>(artworksPath);
  const allArtworksResource = useApiResource<{ items: Artwork[]; total: number }>(exhibitionArtworksUrl(contentKind));
  const placementsResource = useApiResource<{ items: ExhibitionPlacement[]; total: number }>(
    hasWalls ? `/api/exhibitions/${exhibitionId}/placements` : null,
  );

  const [placements, setPlacements] = useState<ExhibitionPlacement[]>(initialPlacements ?? []);
  useEffect(() => {
    if (placementsResource.data) setPlacements(placementsResource.data.items);
    // Only re-sync when a fresh load actually lands — local edits (add/remove/
    // transform) manage `placements` themselves and shouldn't be clobbered by
    // this effect re-running for unrelated reasons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placementsResource.data]);

  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(initialSelection?.kind === "catalog" ? initialSelection.id : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const initialUploadedPlacements = useMemo(() => (imagePlacements ?? []).map(fromSceneImagePlacement), [imagePlacements]);
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>(() => {
    const unique = new Map(initialUploadedPlacements.map((placement) => [placement.image.id, placement.image]));
    return [...unique.values()];
  });
  const [placedUploadedImages, setPlacedUploadedImages] = useState<UploadedImagePlacement[]>(initialUploadedPlacements);
  const [uploadedImagesDirty, setUploadedImagesDirty] = useState(false);
  const [selectedUploadedImageId, setSelectedUploadedImageId] = useState<string | null>(initialSelection?.kind === "upload" ? initialSelection.id : null);
  const [movingUploadedPlacement, setMovingUploadedPlacement] = useState<UploadedImagePlacement | null>(null);
  const [pendingArtwork, setPendingArtwork] = useState<Artwork | null>(null);
  const placingArtworkRef = useRef(false);
  const [pendingImage, setPendingImage] = useState<UploadedImage | null>(null);
  const [dragConflicts, setDragConflicts] = useState<{ id: string; others: string[] } | null>(null);
  const [pendingPlacement, setPendingPlacement] = useState<PendingImagePlacement | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageView, setImageView] = useState<"grid" | "list">("grid");
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [transformMode, setTransformMode] = useState<"translate" | "rotate">("translate");
  const [rotationPivot, setRotationPivot] = useState<[number, number, number] | null>(null);
  const [isPickingRotationPivot, setIsPickingRotationPivot] = useState(false);

  useEffect(() => {
    setRotationPivot(null);
    setIsPickingRotationPivot(false);
  }, [selectedPlacementId, selectedUploadedImageId]);

  useEffect(() => {
    if (!isPickingRotationPivot) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsPickingRotationPivot(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPickingRotationPivot]);

  const handleRotationPivotPick = useCallback((point: [number, number, number]) => {
    setRotationPivot(point);
    setIsPickingRotationPivot(false);
    setTransformMode("rotate");
    setSavedMessage("Rotation pivot set. Drag a rotation ring to rotate around it.");
  }, []);

  useEffect(() => {
    if (!isPreviewFullscreen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsPreviewFullscreen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPreviewFullscreen]);

  const artworks = (artworksResource.data?.items ?? (search.trim() ? [] : initialArtworks ?? [])).filter((artwork) => artwork.verificationStatus === "verified");
  const allArtworks = allArtworksResource.data?.items ?? initialArtworks ?? [];
  const allArtworkById = useMemo(() => new Map(allArtworks.map((artwork) => [artwork.id, artwork])), [allArtworks]);
  const placedArtworks = useMemo(
    () => placements.flatMap((placement) => {
      const artwork = allArtworkById.get(placement.artworkId);
      return artwork ? [{ placement, artwork }] : [];
    }),
    [allArtworkById, placements],
  );
  const levelElevationByWallId = useMemo(() => {
    const elevationByLevelId = new Map(scene.levels.map((sceneLevel) => [sceneLevel.id, sceneLevel.elevation]));
    return new Map(scene.walls.map((wall) => [wall.id, elevationByLevelId.get(wall.levelId) ?? level.elevation]));
  }, [level.elevation, scene.levels, scene.walls]);
  const selectedPlacement = placements.find((placement) => placement.id === selectedPlacementId) ?? null;
  const selectedArtwork = selectedPlacement ? allArtworkById.get(selectedPlacement.artworkId) ?? null : null;
  const selectedUploadedImage = placedUploadedImages.find((placement) => placement.id === selectedUploadedImageId) ?? null;
  const rotationPivotPlanePoint = useMemo<[number, number, number] | undefined>(() => {
    if (selectedPlacement) return [
      selectedPlacement.positionX,
      (levelElevationByWallId.get(selectedPlacement.wallId ?? "") ?? level.elevation) + selectedPlacement.positionY,
      selectedPlacement.positionZ,
    ];
    if (selectedUploadedImage) return [
      selectedUploadedImage.transform.positionX,
      (levelElevationByWallId.get(selectedUploadedImage.wallId) ?? level.elevation) + selectedUploadedImage.transform.positionY,
      selectedUploadedImage.transform.positionZ,
    ];
    return undefined;
  }, [level.elevation, levelElevationByWallId, selectedPlacement, selectedUploadedImage]);

  function updateUploadedPlacements(next: UploadedImagePlacement[]) {
    setPlacedUploadedImages(next);
    onImagePlacementsChange(next.map(toSceneImagePlacement));
    setUploadedImagesDirty(true);
    setSavedMessage(null);
  }

  const fixedSlots = Boolean(GALLERY_ARTWORK_SLOTS[roomTemplateId]);
  function slotOccupied(wallId: string, exceptId?: string) {
    return fixedSlots && [...placements, ...placedUploadedImages].some((item) => item.wallId === wallId && item.id !== exceptId);
  }

  const wallArtworks: (ArtworkFootprint & { id: string })[] = [
      ...placedArtworks.map(({ placement, artwork }) => ({
        ...placement,
        width: artwork.widthCm * placement.scale / 100,
        height: artwork.heightCm * placement.scale / 100,
      })),
      ...placedUploadedImages.map(({ id, wallId, image, transform }) => ({
        ...transform, id, wallId, width: image.widthMeters, height: image.heightMeters,
      })),
  ];

  function conflictingArtworkIds(candidate: ArtworkFootprint) {
    if (fixedSlots) return [];
    const wall = walls.find((item) => item.id === candidate.wallId);
    if (!wall) return [];
    return wallArtworks.filter((other) => other.wallId === wall.id && other.id !== candidate.id
      && artworkFootprintsOverlap(wall, candidate, other)).map(({ id }) => id);
  }

  function overlapsArtwork(candidate: ArtworkFootprint) {
    return conflictingArtworkIds(candidate).length > 0;
  }

  function previewArtworkTransform(id: string, candidate: ArtworkFootprint) {
    const others = conflictingArtworkIds(candidate);
    setDragConflicts((current) => {
      if (!others.length) return null;
      if (current?.id === id && current.others.length === others.length && current.others.every((other, index) => other === others[index])) return current;
      return { id, others };
    });
  }

  const pendingConflictIds = pendingPlacement && pendingImage
    ? conflictingArtworkIds({ ...pendingPlacement, width: pendingImage.widthMeters, height: pendingImage.heightMeters })
    : [];
  const visibleDragConflicts = !isPickingRotationPivot && (dragConflicts?.id === selectedPlacementId || dragConflicts?.id === selectedUploadedImageId)
    ? dragConflicts : null;
  function hasPlacementConflict(id: string) {
    return !previewMode && (pendingConflictIds.includes(id) || visibleDragConflicts?.id === id || Boolean(visibleDragConflicts?.others.includes(id)));
  }

  function startImagePlacement(image: UploadedImage) {
    setPendingArtwork(null);
    const wall = walls.find((candidate) => !slotOccupied(candidate.id));
    if (!wall) {
      setUploadError(fixedSlots ? "All artwork slots are occupied. Remove an artwork to free a slot." : "Draw a wall in Define Space before placing an image.");
      return;
    }
    const transform = wallTransformFor(wall, wallLength(wall) / 2, walls);
    setSelectedUploadedImageId(null);
    setRotationPivot(null);
    setIsPickingRotationPivot(false);
    setMovingUploadedPlacement(null);
    setPendingImage(image);
    setPendingPlacement({ wallId: wall.id, ...transform, positionY: clampArtworkHeight(wall, image.heightMeters, transform.positionY) });
    setSavedMessage(`Move “${image.name}” over ${fixedSlots ? "an empty artwork slot" : "a wall"}, then click to hang it.`);
    setUploadError(null);
  }

  function placementAtPointer(wall: SceneWall, event: ThreeEvent<PointerEvent>, image: UploadedImage): PendingImagePlacement {
    const normal = wallInwardNormal(wall, walls);
    const wallPlane = new THREE.Plane(
      new THREE.Vector3(normal[0], 0, normal[1]),
      -(normal[0] * wall.start[0] + normal[1] * wall.start[1]),
    );
    const wallPoint = event.ray.intersectPlane(wallPlane, new THREE.Vector3()) ?? event.point;
    return wallPlacementAtPoint(wall, [wallPoint.x, wallPoint.y, wallPoint.z], image.heightMeters, levelElevationByWallId.get(wall.id) ?? level.elevation, walls);
  }

  function handleWallPointerMove(event: ThreeEvent<PointerEvent>, wall: SceneWall) {
    if (!pendingImage || busy || slotOccupied(wall.id)) return;
    setPendingPlacement(placementAtPointer(wall, event, pendingImage));
  }

  async function placePendingImage(placement = pendingPlacement) {
    if (!pendingImage || !placement || placingArtworkRef.current) return;
    if (slotOccupied(placement.wallId)) { setError("This artwork slot is already occupied."); return; }
    if (overlapsArtwork({ ...placement, width: pendingImage.widthMeters, height: pendingImage.heightMeters })) {
      setError(OVERLAP_ERROR);
      return;
    }
    setError(null);
    if (pendingArtwork) {
      placingArtworkRef.current = true;
      setBusy(true);
      setError(null);
      try {
        const saved = await apiFetch<ExhibitionPlacement>(`/api/exhibitions/${exhibitionId}/placements`, {
          method: "POST",
          body: JSON.stringify(artworkPlacementRequest(pendingArtwork.id, placement, placements.length)),
        });
        setPlacements((current) => [...current, saved]);
        setSelectedUploadedImageId(null);
        setSelectedPlacementId(saved.id);
        setPendingArtwork(null);
        setPendingImage(null);
        setPendingPlacement(null);
        setSavedMessage("Artwork added to the exhibition.");
      } catch (cause) {
        setError(readError(cause));
      } finally {
        placingArtworkRef.current = false;
        setBusy(false);
      }
      return;
    }
    const slot = getGalleryArtworkSlot(placement.wallId);
    const placementId = movingUploadedPlacement?.id ?? `uploaded-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    updateUploadedPlacements([
      ...placedUploadedImages,
      {
        id: placementId,
        image: slot ? { ...pendingImage, widthMeters: slot.width, heightMeters: slot.height } : pendingImage,
        wallId: placement.wallId,
        transform: { ...placement, rotationX: placement.rotationX ?? 0, rotationZ: placement.rotationZ ?? 0 },
      },
    ]);
    setSelectedUploadedImageId(placementId);
    setSelectedPlacementId(null);
    setMovingUploadedPlacement(null);
    setPendingImage(null);
    setPendingPlacement(null);
    setSavedMessage(`“${pendingImage.name}” placed in the editor. Save layout to keep it in the exhibition.`);
  }

  function cancelPendingImage() {
    if (placingArtworkRef.current) return;
    setPendingArtwork(null);
    if (movingUploadedPlacement) {
      updateUploadedPlacements([...placedUploadedImages, movingUploadedPlacement]);
      setSelectedUploadedImageId(movingUploadedPlacement.id);
    }
    setMovingUploadedPlacement(null);
    setPendingImage(null);
    setPendingPlacement(null);
  }

  function handleWallPointerDown(event: ThreeEvent<PointerEvent>, wall: SceneWall) {
    if (!pendingImage || event.button !== 0 || event.altKey || busy) return;
    event.stopPropagation();
    void placePendingImage(placementAtPointer(wall, event, pendingImage));
  }

  function handlePendingPointerMove(event: ThreeEvent<PointerEvent>) {
    if (!pendingImage || !pendingPlacement || busy) return;
    const wall = walls.find((candidate) => candidate.id === pendingPlacement.wallId);
    if (wall) setPendingPlacement(placementAtPointer(wall, event, pendingImage));
  }

  function selectUploadedImage(placementId: string) {
    setSelectedUploadedImageId(placementId);
    setSelectedPlacementId(null);
  }

  function moveSelectedUploadedImage() {
    if (!selectedUploadedImage || pendingImage) return;
    updateUploadedPlacements(placedUploadedImages.filter((placement) => placement.id !== selectedUploadedImage.id));
    setMovingUploadedPlacement(selectedUploadedImage);
    setPendingImage(selectedUploadedImage.image);
    setPendingPlacement({ wallId: selectedUploadedImage.wallId, ...selectedUploadedImage.transform });
    setSelectedUploadedImageId(null);
    setSavedMessage(`Move “${selectedUploadedImage.image.name}” over ${fixedSlots ? "an empty artwork slot" : "a wall"}, then click to hang it.`);
  }

  function removeSelectedUploadedImage() {
    if (!selectedUploadedImage) return;
    updateUploadedPlacements(placedUploadedImages.filter((placement) => placement.id !== selectedUploadedImage.id));
    setSelectedUploadedImageId(null);
    setSavedMessage("Uploaded image removed.");
  }

  async function uploadImage(file: File) {
    if (!hasWalls) {
      setUploadError("Draw a wall in Define Space before uploading an image.");
      return;
    }
    setUploadingImage(true);
    setUploadError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/uploads/image", { method: "POST", body });
      const payload = await response.json().catch(() => null) as { url?: string; error?: string } | null;
      if (!response.ok || !payload?.url) throw new ApiError(payload?.error ?? "Image upload failed.", response.status);
      const ratio = await readImageAspectRatio(payload.url);
      const size = imageSizeMeters(ratio);
      const image: UploadedImage = {
        id: `image-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        imageUrl: payload.url,
        ...size,
      };
      setUploadedImages((current) => [image, ...current]);
      startImagePlacement(image);
    } catch (cause) {
      setUploadError(readError(cause));
    } finally {
      setUploadingImage(false);
    }
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void uploadImage(file);
  }

  function markDirty(placementId: string) {
    setDirtyIds((current) => new Set(current).add(placementId));
    setSavedMessage(null);
  }

  function updateSelected(patch: Partial<ExhibitionPlacement>) {
    if (!selectedPlacement) return false;
    const nextWallId = patch.wallId ?? selectedPlacement.wallId;
    const slot = getGalleryArtworkSlot(nextWallId);
    if (fixedSlots && (!slot || !nextWallId || slotOccupied(nextWallId, selectedPlacement.id))) { setError("Choose an empty artwork slot."); return false; }
    if (slot) patch = { ...patch, ...gallerySlotTransform(slot) };
    const updated = { ...selectedPlacement, ...patch };
    const geometryChanged = updated.wallId !== selectedPlacement.wallId || TRANSFORM_FIELDS.some(({ name }) => updated[name] !== selectedPlacement[name])
      || updated.rotationX !== selectedPlacement.rotationX || updated.rotationY !== selectedPlacement.rotationY || updated.rotationZ !== selectedPlacement.rotationZ;
    if (geometryChanged && selectedArtwork && overlapsArtwork({
      ...updated,
      width: selectedArtwork.widthCm * updated.scale / 100,
      height: selectedArtwork.heightCm * updated.scale / 100,
    })) {
      setError(OVERLAP_ERROR);
      return false;
    }
    setError(null);
    setPlacements((current) => current.map((placement) => placement.id === updated.id ? updated : placement));
    markDirty(updated.id);
    return true;
  }

  function addArtwork(artwork: Artwork) {
    if (!hasWalls || busy || pendingImage || artwork.verificationStatus !== "verified") return;
    const existing = placements.find((placement) => placement.artworkId === artwork.id);
    if (existing) {
      setSelectedUploadedImageId(null);
      setSelectedPlacementId(existing.id);
      return;
    }
    setSelectedPlacementId(null);
    setError(null);
    startImagePlacement({
      id: artwork.id,
      name: artwork.title,
      imageUrl: artwork.imageUrl,
      widthMeters: artwork.widthCm / 100,
      heightMeters: artwork.heightCm / 100,
    });
    setPendingArtwork(artwork);
  }

  async function removeSelected() {
    if (!selectedPlacement) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/exhibitions/${exhibitionId}/placements/${selectedPlacement.id}`, { method: "DELETE" });
      const remaining = placements.filter((placement) => placement.id !== selectedPlacement.id);
      setPlacements(remaining);
      setDirtyIds((current) => {
        const next = new Set(current);
        next.delete(selectedPlacement.id);
        return next;
      });
      setSelectedPlacementId(remaining[0]?.id ?? null);
      setSavedMessage("Artwork removed.");
    } catch (cause) {
      setError(readError(cause));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (previewMode || busy || !selectedPlacementId && !selectedUploadedImageId) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "w" || key === "e") {
        event.preventDefault();
        setIsPickingRotationPivot(false);
        setTransformMode(key === "w" ? "translate" : "rotate");
        return;
      }
      if (event.key !== "Delete") return;
      event.preventDefault();
      if (selectedUploadedImageId) removeSelectedUploadedImage();
      else void removeSelected();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewMode, busy, selectedPlacement, selectedPlacementId, selectedUploadedImage, selectedUploadedImageId]);

  async function saveLayout() {
    setBusy(true);
    setError(null);
    setSavedMessage(null);
    try {
      const dirty = [...dirtyIds];
      const saved = await Promise.all(dirty.map((placementId) => {
        const placement = placements.find((item) => item.id === placementId);
        if (!placement) return Promise.reject(new Error("A selected placement is no longer available."));
        return apiFetch<ExhibitionPlacement>(`/api/exhibitions/${exhibitionId}/placements/${placementId}`, {
          method: "PATCH",
          body: JSON.stringify({
            positionX: placement.positionX,
            positionY: placement.positionY,
            positionZ: placement.positionZ,
            rotationX: placement.rotationX,
            rotationY: placement.rotationY,
            rotationZ: placement.rotationZ,
            scale: placement.scale,
            wallId: placement.wallId,
            frameStyle: placement.frameStyle,
          }),
        });
      }));
      setPlacements((current) => current.map((placement) => saved.find((item) => item.id === placement.id) ?? placement));
      if (uploadedImagesDirty) {
        const savedScene = await onSaveScene({
          ...scene,
          imagePlacements: placedUploadedImages.map(toSceneImagePlacement),
        });
        if (!savedScene) return;
        setUploadedImagesDirty(false);
      }
      setDirtyIds(new Set());
      setSavedMessage("Layout saved.");
    } catch (cause) {
      setError(readError(cause));
    } finally {
      setBusy(false);
    }
  }

  function changeWall(wallId: string) {
    if (!selectedPlacement) return;
    const wall = walls.find((candidate) => candidate.id === wallId);
    if (!wall) return;
    setRotationPivot(null);
    setIsPickingRotationPivot(false);
    updateSelected({
      ...wallTransformFor(wall, wallLength(wall) / 2, walls),
      positionY: selectedPlacement.positionY,
      wallId,
    });
  }

  const artworkLibrary = (
      <div className="flex max-h-[40vh] flex-col overflow-hidden border-b border-border pb-3">
        <div className="border-b border-border p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-body-sm font-medium text-foreground">Artworks</h3>
            <Button type="button" size="icon" variant="outline" className="size-8" disabled={uploadingImage || busy || Boolean(pendingImage) || !hasWalls} onClick={() => uploadInputRef.current?.click()} aria-label="Upload artwork" title={hasWalls ? "Upload artwork" : "Draw a wall before uploading artwork"}>
              <Plus className="size-4" />
            </Button>
          </div>
          <input ref={uploadInputRef} type="file" accept={IMAGE_UPLOAD_ALLOWED_MIME_TYPES.join(",")} className="hidden" onChange={handleImageInputChange} />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-caption text-muted-foreground">Search your published artworks or upload an image, select it, then click a wall or an empty artwork slot to hang it.</span>
            <div className="flex shrink-0 rounded border border-border p-0.5" role="group" aria-label="Image view">
              <button type="button" className={`rounded px-1.5 py-0.5 text-[11px] ${imageView === "grid" ? "bg-muted text-foreground" : "text-muted-foreground"}`} onClick={() => setImageView("grid")}>Grid</button>
              <button type="button" className={`rounded px-1.5 py-0.5 text-[11px] ${imageView === "list" ? "bg-muted text-foreground" : "text-muted-foreground"}`} onClick={() => setImageView("list")}>List</button>
            </div>
          </div>
          {fixedSlots ? <p className="mt-2 text-caption text-muted-foreground">Place artwork over an existing painting. Images crop to fill the slot; empty slots show the originals.</p> : null}
          {uploadingImage ? <p className="mt-2 text-caption text-muted-foreground">Uploading image...</p> : null}
          {uploadError ? <p className="mt-2 text-caption text-destructive-foreground">{uploadError}</p> : null}
          {!hasWalls ? <p className="mt-2 text-caption text-muted-foreground">Draw a wall in Define Space to enable artwork placement.</p> : null}
          {pendingImage ? (
            <Button type="button" size="sm" variant="outline" className="mt-2 h-7 w-full text-caption" disabled={busy} onClick={cancelPendingImage}>
              {movingUploadedPlacement ? "Cancel move" : "Cancel placement"}
            </Button>
          ) : null}
          <Input
            className="mt-2 h-8 text-caption"
            placeholder="Search published artworks…"
            aria-label="Search published artworks"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {uploadedImages.length ? (
            <div className={imageView === "grid" ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
              {uploadedImages.map((image) => {
                const placed = placedUploadedImages.some((item) => item.image.id === image.id);
                const active = pendingImage?.id === image.id;
                return (
                  <div key={image.id} className={`overflow-hidden rounded-md border ${active ? "border-primary bg-primary/5" : "border-border"}`}>
                    <img src={image.imageUrl} alt={image.name} className={imageView === "grid" ? "h-24 w-full object-cover" : "float-left mr-2 h-12 w-12 object-cover"} />
                    <div className="p-2">
                      <span className="block truncate text-caption font-medium text-foreground">{image.name}</span>
                      <Button type="button" size="sm" variant="outline" className="mt-1.5 h-7 w-full text-caption" disabled={Boolean(pendingImage) || placed} onClick={() => startImagePlacement(image)}>
                        {placed ? "Placed" : active ? "Moving..." : "Place"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
          {uploadedImages.length && artworks.length ? <div className="my-3 border-t border-border" /> : null}
          <p className="mb-2 px-1 text-caption font-medium text-muted-foreground">Published artworks</p>
          {artworksResource.loading && (search.trim() || !initialArtworks) ? (
            <div className="grid gap-2 p-2"><Skeleton className="h-14 rounded-md" /><Skeleton className="h-14 rounded-md" /></div>
          ) : artworksResource.error ? (
            <p className="p-2 text-caption text-destructive-foreground">Couldn&apos;t load your artworks.</p>
          ) : artworks.length ? artworks.map((artwork) => {
            const placement = placements.find((item) => item.artworkId === artwork.id);
            return (
              <div key={artwork.id} className={`mb-2 rounded-md border p-2.5 ${placement?.id === selectedPlacementId || pendingArtwork?.id === artwork.id ? "border-primary bg-primary/5" : "border-border"}`}>
                <button
                  type="button"
                  className="focus-ring flex w-full items-center gap-2 text-left"
                  disabled={busy || Boolean(pendingImage) || !hasWalls}
                  onClick={() => addArtwork(artwork)}
                >
                  <img src={artwork.imageUrl} alt="" className="size-10 shrink-0 rounded object-cover" />
                  <span className="min-w-0">
                    <span className="block truncate text-caption font-medium text-foreground">{artwork.title}</span>
                    <span className="mt-1 flex items-center gap-1.5">{verificationBadge(artwork)}</span>
                  </span>
                </button>
                <div className="mt-1.5">
                  {placement ? (
                    <span className="text-caption text-muted-foreground">In gallery</span>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 w-full text-caption" disabled={busy || !hasWalls || Boolean(pendingImage)} title={hasWalls ? undefined : "Draw a wall before adding artwork."} onClick={() => addArtwork(artwork)}>
                      <Plus className="size-3" /> {pendingArtwork?.id === artwork.id ? (fixedSlots ? "Click an empty slot" : "Click a wall") : "Select to place"}
                    </Button>
                  )}
                </div>
              </div>
            );
          }) : <p className="p-2 text-caption text-muted-foreground">No published artworks found.</p>}
        </div>
      </div>
  );

  return (
    <ExhibitionEditorStepLayout
      workflowNavigation={workflowNavigation}
      fullscreen={isPreviewFullscreen}
      canvas={
        <div className="pointer-events-none absolute inset-0 overflow-hidden">

          {placementsResource.loading && !initialPlacements ? <div className="pointer-events-none absolute inset-0 grid place-items-center text-caption text-muted-foreground">Loading gallery…</div> : null}
          <div className="pointer-events-none absolute right-3 top-3 z-10">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="on-canvas pointer-events-auto bg-surface/90"
              aria-label={isPreviewFullscreen ? "Exit fullscreen preview" : "Open fullscreen preview"}
              title={isPreviewFullscreen ? "Exit fullscreen preview" : "Fullscreen preview"}
              onClick={() => setIsPreviewFullscreen((value) => !value)}
            >
              {isPreviewFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
          </div>
          <div className="on-canvas pointer-events-none absolute bottom-3 left-3 rounded bg-surface/90 px-2.5 py-1.5 text-caption text-muted-foreground">
            {isPickingRotationPivot ? "Click a point in the editor to set the rotation center · Esc to cancel" : "Left click select · Alt+left-drag orbit · middle-drag pan · right mouse + W/A/S/D fly · Q down / E up · hold Shift for 2× speed · scroll to zoom"}
          </div>
        </div>
      }
     viewport={<ExhibitionEditorViewport
            level={level}
            scene={scene}
            walls={walls}
            placementOnlyWallIds={placementOnlyWallIds}
            doors={scene.doors ?? []}
            windows={scene.windows ?? []}
            stairs={scene.stairs ?? []}
            roofLoops={roofLoops}
            showCeilings={false}
            roomTemplateId={roomTemplateId}
            style={style}
            readOnly
            cameraPoseRef={cameraPoseRef}
            rotationPivotPicking={isPickingRotationPivot}
            rotationPivotPlanePoint={rotationPivotPlanePoint}
            onRotationPivotPick={handleRotationPivotPick}
            onWallPointerMove={pendingImage ? handleWallPointerMove : undefined}
            onWallPointerDown={pendingImage ? handleWallPointerDown : undefined}
            onDeselect={() => {
              if (pendingArtwork || pendingImage || isPickingRotationPivot) return;
              setSelectedPlacementId(null);
              setSelectedUploadedImageId(null);
            }}
            selectedWallId={null}
            onSelectWall={() => undefined}
            onGroundPointerDown={() => false}
            onGroundPointerUp={() => undefined}
            onGroundPointerCancel={() => undefined}
            onBeginWallEndpointDrag={() => undefined}
            onMoveWallEndpoint={() => undefined}
            onEndWallEndpointDrag={() => undefined}
            sceneContent={
              <>
                {placedArtworks.map(({ placement, artwork }) => {
                  const position: [number, number, number] = [placement.positionX, (levelElevationByWallId.get(placement.wallId ?? "") ?? level.elevation) + placement.positionY, placement.positionZ];
                  const rotation: [number, number, number] = [placement.rotationX, placement.rotationY, placement.rotationZ].map(THREE.MathUtils.degToRad) as [number, number, number];
                  const onSelect = () => { setSelectedPlacementId(placement.id); setSelectedUploadedImageId(null); };
                  const elevation = levelElevationByWallId.get(placement.wallId ?? "") ?? level.elevation;
                  const onTransformChange = (nextPosition: TransformPoint, nextRotation: TransformPoint) =>
                    updateSelected(artworkTransformAt(nextPosition, nextRotation, elevation));
                  const onTransformPreview = (nextPosition: TransformPoint, nextRotation: TransformPoint) =>
                    previewArtworkTransform(placement.id, {
                      ...placement,
                      ...artworkTransformAt(nextPosition, nextRotation, elevation),
                      width: artwork.widthCm * placement.scale / 100,
                      height: artwork.heightCm * placement.scale / 100,
                    });
                  return !fixedSlots && !previewMode && placement.id === selectedPlacementId && !isPickingRotationPivot ? (
                    <ArtworkTransformGizmo
                      key={placement.id}
                      position={position}
                      rotation={rotation}
                      pivotPosition={transformMode === "rotate" ? rotationPivot ?? position : position}
                      mode={transformMode}
                      widthMeters={(artwork.widthCm / 100) * placement.scale}
                      heightMeters={(artwork.heightCm / 100) * placement.scale}
                      imageUrl={artwork.imageUrl}
                      frameColor={frameColorFor(placement.frameStyle)}
                      placementConflict={hasPlacementConflict(placement.id)}
                      onSelect={onSelect}
                      onTransformPreview={onTransformPreview}
                      onPreviewEnd={() => setDragConflicts(null)}
                      onTransformChange={onTransformChange}
                    />
                  ) : (
                    <ArtworkMesh
                      wallId={placement.wallId}
                      key={placement.id}
                      position={position}
                      rotation={rotation}
                      widthMeters={(artwork.widthCm / 100) * placement.scale}
                      heightMeters={(artwork.heightCm / 100) * placement.scale}
                      imageUrl={artwork.imageUrl}
                      frameColor={frameColorFor(placement.frameStyle)}
                      placementConflict={hasPlacementConflict(placement.id)}
                      selected={!previewMode && placement.id === selectedPlacementId}
                      onSelect={previewMode || isPickingRotationPivot ? undefined : onSelect}
                    />
                  );
                })}
                {placedUploadedImages.map(({ id, image, wallId, transform }) => {
                  const position: [number, number, number] = [transform.positionX, (levelElevationByWallId.get(wallId) ?? level.elevation) + transform.positionY, transform.positionZ];
                  const rotation: [number, number, number] = [transform.rotationX, transform.rotationY, transform.rotationZ].map(THREE.MathUtils.degToRad) as [number, number, number];
                  const elevation = levelElevationByWallId.get(wallId) ?? level.elevation;
                  const onTransformPreview = (nextPosition: TransformPoint, nextRotation: TransformPoint) =>
                    previewArtworkTransform(id, {
                      ...artworkTransformAt(nextPosition, nextRotation, elevation),
                      id, wallId, width: image.widthMeters, height: image.heightMeters,
                    });
                  const onTransformChange = (nextPosition: TransformPoint, nextRotation: TransformPoint) => {
                    const nextTransform = artworkTransformAt(nextPosition, nextRotation, elevation);
                    if (overlapsArtwork({ ...nextTransform, id, wallId, width: image.widthMeters, height: image.heightMeters })) {
                      setError(OVERLAP_ERROR);
                      return false;
                    }
                    setError(null);
                    updateUploadedPlacements(placedUploadedImages.map((placement) => placement.id === id
                      ? { ...placement, transform: nextTransform }
                      : placement));
                    return true;
                  };
                  return !fixedSlots && !previewMode && id === selectedUploadedImageId && !isPickingRotationPivot ? (
                    <ArtworkTransformGizmo
                      key={id}
                      position={position}
                      rotation={rotation}
                      pivotPosition={transformMode === "rotate" ? rotationPivot ?? position : position}
                      mode={transformMode}
                      widthMeters={image.widthMeters}
                      heightMeters={image.heightMeters}
                      imageUrl={image.imageUrl}
                      frameColor="#2a2622"
                      placementConflict={hasPlacementConflict(id)}
                      onSelect={() => selectUploadedImage(id)}
                      onTransformPreview={onTransformPreview}
                      onPreviewEnd={() => setDragConflicts(null)}
                      onTransformChange={onTransformChange}
                    />
                  ) : (
                    <ArtworkMesh
                      wallId={wallId}
                      key={id}
                      position={position}
                      rotation={rotation}
                      widthMeters={image.widthMeters}
                      heightMeters={image.heightMeters}
                      imageUrl={image.imageUrl}
                      frameColor="#2a2622"
                      placementConflict={hasPlacementConflict(id)}
                      selected={!previewMode && id === selectedUploadedImageId}
                      onSelect={previewMode || isPickingRotationPivot ? undefined : () => selectUploadedImage(id)}
                    />
                  );
                })}
                {!previewMode && pendingImage && pendingPlacement ? (
                  <ArtworkMesh
                    wallId={pendingPlacement.wallId}
                    key={pendingImage.id}
                    position={[pendingPlacement.positionX, (levelElevationByWallId.get(pendingPlacement.wallId) ?? level.elevation) + pendingPlacement.positionY, pendingPlacement.positionZ]}
                    rotationY={(pendingPlacement.rotationY * Math.PI) / 180}
                    widthMeters={pendingImage.widthMeters}
                    heightMeters={pendingImage.heightMeters}
                    imageUrl={pendingImage.imageUrl}
                    frameColor="#c9a227"
                    placementConflict={pendingConflictIds.length > 0}
                    onPointerMove={handlePendingPointerMove}
                    onPlace={() => { if (!busy) void placePendingImage(); }}
                  />
                ) : null}
              </>
            }
          />}>
      <div className="p-3">
        {artworkLibrary}
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div>
            <h3 className="text-body-sm font-medium text-foreground">Properties</h3>
            {selectedArtwork ? <p className="mt-0.5 truncate text-caption text-muted-foreground">{selectedArtwork.title}</p> : selectedUploadedImage ? <p className="mt-0.5 truncate text-caption text-muted-foreground">{selectedUploadedImage.image.name}</p> : <p className="mt-0.5 text-caption text-muted-foreground">Select a placed artwork.</p>}
          </div>
          <Button size="sm" disabled={busy || (dirtyIds.size === 0 && !uploadedImagesDirty)} onClick={() => void saveLayout()}>
            <Check className="size-3.5" /> {busy ? "Saving…" : "Save layout"}
          </Button>
        </div>

        {!fixedSlots && (selectedUploadedImage || selectedPlacement) ? (
          <div className="flex flex-wrap gap-2 pt-3">
            <span className="w-full text-caption text-muted-foreground">W: Move ? E: Rotate</span>
            <Button type="button" variant={isPickingRotationPivot ? "primary" : "outline"} disabled={busy || Boolean(pendingImage)} onClick={() => { setTransformMode("rotate"); setIsPickingRotationPivot((value) => !value); }}>
              {isPickingRotationPivot ? "Cancel pivot" : rotationPivot ? "Change rotation pivot" : "Set rotation pivot"}
            </Button>
            {rotationPivot ? <Button type="button" variant="outline" disabled={busy} onClick={() => setRotationPivot(null)}>Reset</Button> : null}
          </div>
        ) : null}

        {selectedUploadedImage ? (
          <div className="grid gap-3 pt-3">
            <p className="text-caption text-muted-foreground">Uploaded artworks are saved with this exhibition.</p>
            <Button variant="outline" disabled={Boolean(pendingImage)} onClick={moveSelectedUploadedImage}>Move artwork</Button>
            <Button variant="outline" className="text-destructive-foreground" onClick={removeSelectedUploadedImage}>Delete artwork</Button>
          </div>
        ) : selectedPlacement ? (
          <div className="grid gap-3 pt-3">
            <label className="grid gap-1 text-caption font-medium text-foreground">
              {fixedSlots ? "Artwork slot" : "Wall"}
              <select
                className="focus-ring h-9 w-full rounded-md border border-border bg-surface px-2 text-caption"
                value={walls.some((wall) => wall.id === selectedPlacement.wallId) ? selectedPlacement.wallId : walls[0].id}
                disabled={busy}
                onChange={(event) => changeWall(event.target.value)}
              >
                {walls.map((wall, index) => <option key={wall.id} value={wall.id} disabled={slotOccupied(wall.id, selectedPlacement.id)}>{fixedSlots ? "Slot" : "Wall"} {index + 1}</option>)}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              {TRANSFORM_FIELDS.map((field) => (
                <label key={field.name} className="grid gap-1 text-caption text-muted-foreground">
                  {field.label}
                  <Input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    className="h-8 text-caption"
                    value={selectedPlacement[field.name]}
                    disabled={busy || fixedSlots}
                    onChange={(event) => {
                      if (event.target.value.trim()) updateSelected({ [field.name]: Number(event.target.value) } as Partial<ExhibitionPlacement>);
                    }}
                  />
                </label>
              ))}
            </div>
            <label className="grid gap-1 text-caption font-medium text-foreground">
              Frame
              <select
                className="focus-ring h-9 w-full rounded-md border border-border bg-surface px-2 text-caption"
                value={FRAME_STYLES.some((style) => style.id === selectedPlacement.frameStyle) ? selectedPlacement.frameStyle : "dark-wood"}
                disabled={busy}
                onChange={(event) => updateSelected({ frameStyle: event.target.value })}
              >
                {FRAME_STYLES.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
              </select>
            </label>

            {selectedArtwork ? (
              <div className="rounded-md bg-muted/40 p-2.5 text-caption text-muted-foreground">
                <p>{selectedArtwork.widthCm} × {selectedArtwork.heightCm} cm</p>
                <p className="mt-1 capitalize">Availability: {selectedArtwork.availability}</p>
              </div>
            ) : null}

            <Button variant="outline" className="text-destructive-foreground" disabled={busy} onClick={() => void removeSelected()}>
              <Trash2 className="size-3.5" /> Remove from gallery
            </Button>
          </div>
        ) : (
          <p className="pt-3 text-caption text-muted-foreground">Add an artwork, or select one already placed, to edit its position, rotation, wall, and frame.</p>
        )}

        {error ? <p className="mt-3 text-caption text-destructive-foreground">{error}</p> : null}
        {savedMessage ? <p className="mt-3 text-caption text-primary">{savedMessage}</p> : null}
        <p className="mt-3 border-t border-border pt-3 text-caption text-muted-foreground">
          {placements.length + placedUploadedImages.length} artwork{placements.length + placedUploadedImages.length === 1 ? "" : "s"} placed
        </p>
      </div>
    </ExhibitionEditorStepLayout>
  );
}
