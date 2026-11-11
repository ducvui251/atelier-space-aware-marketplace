"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFrame, useThree } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import { GALLERY_ARTWORK_SLOTS, gallerySlotTransform, type Artwork, type GalleryArtworkSlot } from "@atelier/contracts";
import { SLOT_AUDIT_CALIBRATION_IMAGE } from "@/lib/image-hosts";
import { SpatialCanvas } from "../SpatialCanvas";
import { ExhibitionLiveScene, type CameraOverride, type PlacedArtwork } from "../exhibition/ExhibitionLiveScene";
import { SceneReady } from "../exhibition/ExhibitionLoading";
import { slotAuditView, type SlotAuditViewName } from "./slot-audit-view";

const CANVAS_PX = 640;
/** SpatialCanvas's camera fov; only used for the first view, show() reads the live camera. */
const INITIAL_FOV = 60;
const NO_SLOTS: readonly GalleryArtworkSlot[] = [];

export interface SlotAuditApi {
  ready: boolean;
  slotCount: number;
  show(slot: number, view: SlotAuditViewName): Promise<{ metersPerPixel: number }>;
}

declare global {
  interface Window { __slotAudit?: SlotAuditApi }
}

function calibrationWorks(galleryId: string, slots: readonly GalleryArtworkSlot[]): PlacedArtwork[] {
  const now = new Date(0).toISOString();
  return slots.map((slot, index) => ({
    placement: { id: `slot-audit-${index}`, exhibitionId: "slot-audit", artworkId: `slot-audit-${index}`, wallId: `premade-${galleryId}-${index}`, ...gallerySlotTransform(slot), createdAt: now, updatedAt: now },
    artwork: { id: `slot-audit-${index}`, widthCm: slot.width * 100, heightCm: slot.height * 100, imageUrl: SLOT_AUDIT_CALIBRATION_IMAGE, availability: "available" } as Artwork,
  }));
}

/** Inside the canvas: publishes window.__slotAudit and resolves show() once the new view has rendered twice. */
function SlotAuditDriver({ slots, ready, override, onShow }: { slots: readonly GalleryArtworkSlot[]; ready: boolean; override: CameraOverride; onShow: (override: CameraOverride) => void }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const canvas = useThree((state) => state.gl.domElement);
  const requested = useRef<(() => void) | null>(null);
  const waiting = useRef<{ frames: number; resolve: () => void } | null>(null);

  // Runs after the new override is committed, so every frame counted below already uses it.
  useEffect(() => {
    if (!requested.current) return;
    waiting.current = { frames: 0, resolve: requested.current };
    requested.current = null;
  }, [override]);

  // A frame callback runs before that frame renders: the third one after the commit means two frames are on screen.
  useFrame(() => {
    const pending = waiting.current;
    if (pending && ++pending.frames > 2) { waiting.current = null; pending.resolve(); }
  });

  useEffect(() => {
    window.__slotAudit = {
      ready,
      slotCount: slots.length,
      show(index, view) {
        const slot = slots[index];
        if (!slot) return Promise.reject(new Error(`No slot ${index}; this gallery has ${slots.length}.`));
        const next = slotAuditView(slot, view, camera.fov, size.width / size.height);
        return new Promise((resolve) => {
          requested.current = () => resolve({ metersPerPixel: next.viewHeightMeters / canvas.clientHeight });
          onShow({ position: next.position, target: next.target, near: next.near });
        });
      },
    };
    return () => { delete window.__slotAudit; };
  }, [camera, canvas, onShow, ready, size, slots]);

  return null;
}

/**
 * Dev-only slot audit: the gallery as visitors see it (same model and ArtworkMesh path), with every slot holding the
 * magenta calibration image, and a fixed camera aimed at one slot at a time by window.__slotAudit.show().
 */
export function SlotAuditScene({ galleryId }: { galleryId: string }) {
  const slots = GALLERY_ARTWORK_SLOTS[galleryId] ?? NO_SLOTS;
  const placedArtworks = useMemo(() => calibrationWorks(galleryId, slots), [galleryId, slots]);
  const [override, setOverride] = useState<CameraOverride>(() => {
    const first = slots[0] ? slotAuditView(slots[0], "front", INITIAL_FOV, 1) : { position: [0, 1.6, 4] as [number, number, number], target: [0, 1.6, 0] as [number, number, number], near: 0.1 };
    return { position: first.position, target: first.target, near: first.near };
  });
  const [ready, setReady] = useState(false);
  // WebGL needs the browser; render nothing on the server.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  // Portalled to <body> and pinned to the top-left corner over the site header and footer, so screenshots never catch page chrome.
  return createPortal(
    <div style={{ position: "fixed", top: 0, left: 0, zIndex: 1000, width: CANVAS_PX, height: CANVAS_PX }} data-slot-audit-ready={ready}>
      <SpatialCanvas>
        <Suspense fallback={null}>
          <ExhibitionLiveScene roomTemplateId={galleryId} placedArtworks={placedArtworks} cameraOverride={override} />
          <SceneReady onReady={() => setReady(true)} requireAllImages />
          <SlotAuditDriver slots={slots} ready={ready} override={override} onShow={setOverride} />
        </Suspense>
      </SpatialCanvas>
    </div>,
    document.body,
  );
}
