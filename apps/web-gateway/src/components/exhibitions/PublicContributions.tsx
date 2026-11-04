"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getGroupExhibitionSlots, type Artwork, type Exhibition, type ExhibitionPlacement } from "@atelier/contracts";
import { useAuth } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { exhibitionArtworksUrl } from "@/lib/exhibition-artworks";
import { Button } from "@/components/ui/button";

export function PublicContributions({ exhibition, placements, onChanged }: { exhibition: Exhibition; placements: ExhibitionPlacement[]; onChanged?: () => void }) {
  const { currentUser } = useAuth();
  const router = useRouter();
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [slotId, setSlotId] = useState("");
  const [artworkId, setArtworkId] = useState("");
  const [placementId, setPlacementId] = useState("");
  const [reasonCode, setReasonCode] = useState("UNSUITABLE_POSITION");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (currentUser && ["artist", "admin"].includes(currentUser.role)) apiFetch<{ items: Artwork[] }>(exhibitionArtworksUrl(exhibition.contentKind, { all: "1" })).then(result => setArtworks(result.items)).catch(() => setError("Could not load artworks. Please try again."));
  }, [currentUser?.role]);
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  // An AI exhibition's theme is "AI-generated", not an art style: any of the artist's AI works fits.
  const eligible = artworks.filter(artwork => artwork.verificationStatus === "verified" && (exhibition.contentKind === "ai" || artwork.style.some(style => normalize(style) === normalize(exhibition.themeStyle ?? ""))));
  const own = placements.filter(p => p.contributorId === currentUser?.artistId || artworks.some(a => a.id === p.artworkId));
  useEffect(() => {
    if (slotId && placements.some(placement => placement.wallId === slotId && placement.id !== placementId)) {
      setSlotId("");
      setError("This position has just been filled. Choose another empty position.");
    }
  }, [placements, slotId, placementId]);
  async function submit(body: unknown) {
    setBusy(true); setError("");
    try { await apiFetch(`/api/exhibitions/${exhibition.id}/contributions`, { method: "POST", body: JSON.stringify(body) }); setSlotId(""); router.refresh(); onChanged?.(); setPlacementId(""); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not update your contribution. Please try again."); router.refresh(); onChanged?.(); }
    finally { window.dispatchEvent(new CustomEvent("exhibition-contributions-changed", { detail: exhibition.id })); setBusy(false); }
  }
  if (currentUser?.role === "artist" && exhibition.status !== "artists") return <p className="mt-4 text-body-sm text-muted-foreground">Artist contributions are closed. Enjoy the exhibition.</p>;
  if (!currentUser || !["artist", "admin"].includes(currentUser.role)) return <p>Sign in with a verified artist account to contribute artwork.</p>;
  const selectClass = "min-w-0 w-full rounded border border-border bg-surface p-2 text-foreground";
  return <div className="mt-6 grid gap-3">
    <p>Theme: {exhibition.themeStyle} · {placements.length}/{exhibition.totalSlots} positions</p>
    {(currentUser.role === "admin" ? placements : own).length > 0 && <label className="grid gap-1">{currentUser.role === "admin" ? "Artist contributions" : "Your contributions"}
      <select className={selectClass} value={placementId} onChange={e => setPlacementId(e.target.value)}>
        <option value="">{currentUser.role === "admin" ? "Select a contribution" : "Add a new contribution"}</option>
        {(currentUser.role === "admin" ? placements : own).map(p => <option key={p.id} value={p.id}>{p.wallId} · {artworks.find(a => a.id === p.artworkId)?.title ?? p.artworkId}</option>)}
      </select>
    </label>}
    {currentUser.role === "artist" ? <>
      {!eligible.length && <p className="rounded-md border border-border p-3 text-body-sm text-muted-foreground">You have no verified artworks matching this theme yet. Choose another exhibition or return after your artwork is verified.</p>}
      <label className="grid gap-1">Position<select className={selectClass} value={slotId} onChange={e => setSlotId(e.target.value)}><option value="">Choose an available position</option>
        {getGroupExhibitionSlots(exhibition.roomTemplateId, exhibition.scene).map((slot, index) => { const id = slot.id; const occupied = placements.some(p => p.wallId === id && p.id !== placementId); return <option key={id} value={id} disabled={occupied}>Position {index + 1}{occupied ? " — occupied" : ""}</option>; })}
      </select></label>
      <label className="grid gap-1">Your artwork<select className={selectClass} value={artworkId} onChange={e => setArtworkId(e.target.value)}><option value="">Choose a verified artwork</option>{eligible.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
      <Button disabled={busy || !slotId || !artworkId || exhibition.status !== "artists"} onClick={() => submit({ action: "place", slotId, artworkId, placementId: placementId || undefined })}>{placementId ? "Update contribution" : "Place artwork"}</Button>
      {own.length > 0 && <Button variant="outline" disabled={busy || !placementId} onClick={() => submit({ action: "withdraw", placementId })}>Withdraw selected artwork</Button>}
    </> : placements.length ? <>
      <label className="grid gap-1">Removal reason<select className={selectClass} value={reasonCode} onChange={e => setReasonCode(e.target.value)}><option value="UNSUITABLE_POSITION">Unsuitable position</option><option value="UNSUITABLE_ARTWORK">Unsuitable artwork</option></select></label>
      <p>{reasonCode === "UNSUITABLE_POSITION" ? "The artist can place this artwork in another position." : "This artwork will no longer be eligible for this exhibition."}</p>
      <label className="grid gap-1">Note to the artist<textarea className={selectClass} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <Button disabled={busy || !placementId} onClick={() => submit({ action: "remove", placementId, reasonCode, note })}>Remove contribution</Button>
    </> : <p className="text-body-sm text-muted-foreground">No artist contributions to manage yet.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
