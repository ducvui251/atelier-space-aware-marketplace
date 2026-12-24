"use client";

import { getGalleryArtworkSlot, type GalleryArtworkSlot } from "@atelier/contracts";
import { GalleryPanelGeometry } from "./GalleryPanelGeometry";
import { useEffect, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { SRGBColorSpace, Texture, TextureLoader } from "three";
import { textureImageUrl } from "@/lib/image-hosts";
import { fitWithin, isClickDelta } from "./exhibition/viewer-input";

interface ArtworkMeshProps {
  wallId?: string | null;
  position: [number, number, number];
  rotationY?: number;
  rotation?: [number, number, number];
  widthMeters: number;
  heightMeters: number;
  color?: string;
  frameColor?: string;
  imageUrl?: string;
  sold?: boolean;
  /** Badge under the work ("Reserved", "Sold"); when given (even as null) it replaces the `sold` flag. */
  statusLabel?: string | null;
  selected?: boolean;
  placementConflict?: boolean;
  /** When provided, the artwork is hoverable/clickable and shows a highlight. */
  onSelect?: () => void;
  /** Used by the Add Content ghost image while it is being positioned. */
  onPointerMove?: (event: ThreeEvent<PointerEvent>) => void;
  onPlace?: () => void;
}

const FRAME_DEPTH = 0.04;
const FRAME_BORDER = 0.05;
const HOVER_COLOR = "#c9a227";
const CONFLICT_COLOR = "#cf303c";

function ColorPanel({
  widthMeters,
  heightMeters,
  color,
  outline,
}: {
  widthMeters: number;
  heightMeters: number;
  color: string;
  outline?: GalleryArtworkSlot["outline"];
}) {
  return (
    <mesh position={[0, 0, FRAME_DEPTH / 2 + 0.001]}>
      <GalleryPanelGeometry width={widthMeters} height={heightMeters} outline={outline} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

// Decoded photos, kept so a painting that is mounted again (the editor swaps its works between
// steps) shows at once instead of downloading and flashing its placeholder.
const loadedImages = new Map<string, unknown>();
const MAX_LOADED_IMAGES = 100;

function TexturedPanel({
  widthMeters,
  heightMeters,
  textureUrl,
  color,
  onAspect,
  cover = false,
  outline,
}: {
  widthMeters: number;
  heightMeters: number;
  textureUrl: string;
  cover?: boolean;
  color: string;
  outline?: GalleryArtworkSlot["outline"];
  /** Called once with the photo's real width / height so the parent can size the frame to it. */
  onAspect?: (aspect: number) => void;
}) {
  const [texture, setTexture] = useState<Texture | null>(null);
  // Anisotropic filtering keeps a painting sharp when it is seen at an angle along a wall.
  const anisotropy = useThree((state) => Math.min(8, state.gl.capabilities.getMaxAnisotropy()));
  const renderer = useThree((state) => state.gl);
  const onAspectRef = useRef(onAspect);
  onAspectRef.current = onAspect;
  useEffect(() => {
    let active = true;
    let loadedTexture: Texture | null = null;
    const show = (loaded: Texture) => {
      if (!active) {
        loaded.dispose();
        return;
      }
      loaded.colorSpace = SRGBColorSpace;
      loaded.anisotropy = anisotropy;
      loaded.needsUpdate = true;
      loadedTexture = loaded;
      const image = loaded.image as { width?: number; height?: number } | undefined;
      if (image?.width && image.height) {
        const aspect = image.width / image.height;
        if (cover) {
          const target = widthMeters / heightMeters;
          loaded.repeat.set(Math.min(1, target / aspect), Math.min(1, aspect / target));
          loaded.offset.set((1 - loaded.repeat.x) / 2, (1 - loaded.repeat.y) / 2);
        } else onAspectRef.current?.(aspect);
      }
      // Upload every painting, including those outside the initial camera view,
      // before the loading manager reports this image as finished.
      renderer.initTexture(loaded);
      setTexture(loaded);
    };
    const cached = loadedImages.get(textureUrl);
    if (cached) show(new Texture(cached as HTMLImageElement));
    else new TextureLoader().load(textureUrl, (loaded) => {
      loadedImages.set(textureUrl, loaded.image);
      if (loadedImages.size > MAX_LOADED_IMAGES) loadedImages.delete(loadedImages.keys().next().value!);
      show(loaded);
    }, undefined, () => {
      if (active) setTexture(null);
    });
    return () => {
      active = false;
      loadedTexture?.dispose();
    };
  }, [anisotropy, renderer, textureUrl, cover, widthMeters, heightMeters]);

  if (!texture) return <ColorPanel widthMeters={widthMeters} heightMeters={heightMeters} color={color} outline={outline} />;
  return <mesh position={[0, 0, FRAME_DEPTH / 2 + 0.001]}><GalleryPanelGeometry width={widthMeters} height={heightMeters} outline={outline} /><meshStandardMaterial map={texture} /></mesh>;
}

/**
 * Artwork frame rendered at real dimensions (widthMeters/heightMeters come
 * from the artwork's widthCm/heightCm, converted 1cm = 0.01 three.js units).
 * Renders the real image when `imageUrl` is given, falling back to a
 * placeholder color panel while it loads, when it fails to load, or when no
 * image is available. Hoverable/clickable (highlighted frame) when `onSelect`
 * is provided.
 */
export function ArtworkMesh({
  wallId,
  position,
  rotationY = 0,
  rotation,
  widthMeters,
  heightMeters,
  color = "#8a8578",
  frameColor = "#2a2622",
  imageUrl,
  sold = false,
  statusLabel,
  selected = false,
  placementConflict = false,
  onSelect,
  onPointerMove,
  onPlace,
}: ArtworkMeshProps) {
  const slot = getGalleryArtworkSlot(wallId);
  if (slot) { widthMeters = slot.width; heightMeters = slot.height; }
  const [hovered, setHovered] = useState(false);
  const interactive = Boolean(onSelect);
  const highlighted = hovered || selected;
  const highlightColor = placementConflict ? CONFLICT_COLOR : highlighted ? HOVER_COLOR : undefined;
  const textureUrl = textureImageUrl(imageUrl);
  const [measured, setMeasured] = useState<{ url: string; aspect: number } | null>(null);
  // The photo's own shape wins over the catalog size (cm), which often includes mounts and would stretch it.
  const aspect = measured && measured.url === textureUrl ? measured.aspect : null;
  const shown = aspect && !slot ? fitWithin({ w: widthMeters, h: heightMeters }, aspect) : { w: widthMeters, h: heightMeters };
  const placeholder = <ColorPanel widthMeters={widthMeters} heightMeters={heightMeters} color={color} outline={slot?.outline} />;

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(true);
    document.body.style.cursor = "pointer";
  };
  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(false);
    document.body.style.cursor = "auto";
  };
  const badge = statusLabel !== undefined ? statusLabel : sold ? "Sold" : null;
  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!isClickDelta(event.delta)) return; // a look-around drag that happened to end on this work
    event.stopPropagation();
    onPlace?.();
    if (!onPlace) onSelect?.();
  };

  return (
    <group
      position={position}
      rotation={slot?.rotation ? [...slot.rotation.map(value => value * Math.PI / 180)] as [number, number, number] : rotation ?? [0, rotationY, 0]}
      onPointerOver={interactive ? handlePointerOver : undefined}
      onPointerOut={interactive ? handlePointerOut : undefined}
      onPointerMove={onPointerMove}
      onClick={interactive || onPlace ? handleClick : undefined}
    >
      <mesh>
        {slot?.outline ? <GalleryPanelGeometry width={shown.w} height={shown.h} outline={slot.outline} /> : <boxGeometry args={[shown.w + (slot ? 0 : FRAME_BORDER), shown.h + (slot ? 0 : FRAME_BORDER), FRAME_DEPTH]} />}
        <meshStandardMaterial
          color={highlightColor ?? frameColor}
          emissive={highlightColor ?? "#000000"}
          emissiveIntensity={highlightColor ? 0.4 : 0}
        />
      </mesh>
      {textureUrl ? (
        <TexturedPanel cover={Boolean(slot)} key={textureUrl} widthMeters={shown.w} heightMeters={shown.h} textureUrl={textureUrl} color={color} outline={slot?.outline} onAspect={(next) => setMeasured({ url: textureUrl, aspect: next })} />
      ) : (
        placeholder
      )}
      {placementConflict ? (
        <mesh position={[0, 0, FRAME_DEPTH / 2 + 0.003]}>
          <planeGeometry args={[shown.w, shown.h]} />
          <meshBasicMaterial color={CONFLICT_COLOR} transparent opacity={0.22} depthWrite={false} />
        </mesh>
      ) : null}
      {badge ? (
        <Html position={[0, -shown.h / 2 - 0.12, FRAME_DEPTH / 2 + 0.01]} center distanceFactor={8}>
          <span className="rounded bg-black/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
            {badge}
          </span>
        </Html>
      ) : null}
    </group>
  );
}
