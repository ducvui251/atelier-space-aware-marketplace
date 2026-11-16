import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import { getExhibitionRoomOption } from "@/components/exhibitions/exhibition-room-options";
import { SlotAuditScene } from "@/components/spatial/slot-audit/SlotAuditScene";

export const metadata: Metadata = {
  title: "Slot audit",
  robots: { index: false, follow: false },
};

/**
 * Dev-only: renders a pre-made gallery with every artwork slot filled by a calibration image, and exposes
 * `window.__slotAudit.show(slot, view)` so a script can screenshot each slot against the room model.
 */
export default async function SlotAuditPage({ searchParams }: { searchParams: Promise<{ gallery?: string | string[] }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { gallery } = await searchParams;
  if (typeof gallery !== "string" || !Object.hasOwn(GALLERY_ARTWORK_SLOTS, gallery) || !getExhibitionRoomOption(gallery)?.modelFile) notFound();
  return <SlotAuditScene galleryId={gallery} />;
}
