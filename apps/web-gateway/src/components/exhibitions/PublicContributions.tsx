"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Exhibition, ExhibitionPlacement } from "@atelier/contracts";
import { useAuth } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { canManageRoom } from "@/lib/private-group-ui";
import { Button } from "@/components/ui/button";

export function PublicContributions({ exhibition, placements, artworkTitles, onChanged }: { exhibition: Exhibition; placements: ExhibitionPlacement[]; artworkTitles: ReadonlyMap<string, string>; onChanged?: () => void }) {
  const { currentUser } = useAuth();
  const router = useRouter();
  const [placementId, setPlacementId] = useState("");
  const [reasonCode, setReasonCode] = useState("UNSUITABLE_POSITION");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!canManageRoom(exhibition, { role: currentUser?.role, artistId: currentUser?.artistId })) return null;
  const selected = placements.find(placement => placement.id === placementId);
  async function remove() {
    setBusy(true); setError("");
    try {
      await apiFetch(`/api/exhibitions/${exhibition.id}/contributions`, { method: "POST", body: JSON.stringify({ action: "remove", placementId, reasonCode, note }) });
      router.refresh(); onChanged?.(); setPlacementId("");
    }
    catch (error) { setError(error instanceof Error ? error.message : "Could not update your contribution. Please try again."); router.refresh(); onChanged?.(); }
    finally { window.dispatchEvent(new CustomEvent("exhibition-contributions-changed", { detail: exhibition.id })); setBusy(false); }
  }
  const selectClass = "min-w-0 w-full rounded border border-border bg-surface p-2 text-foreground";
  return <div className="mt-6 grid gap-3">
    <p>Theme: {exhibition.themeStyle} · {placements.length}/{exhibition.totalSlots} positions</p>
    {placements.length > 0 && <label className="grid gap-1">Artist contributions
      <select className={selectClass} value={selected?.id ?? ""} onChange={e => setPlacementId(e.target.value)}>
        <option value="">Select a contribution</option>
        {placements.map(p => <option key={p.id} value={p.id}>{artworkTitles.get(p.artworkId) ?? p.wallId}</option>)}
      </select>
    </label>}
    {placements.length ? <>
      <label className="grid gap-1">Removal reason<select className={selectClass} value={reasonCode} onChange={e => setReasonCode(e.target.value)}><option value="UNSUITABLE_POSITION">Unsuitable position</option><option value="UNSUITABLE_ARTWORK">Unsuitable artwork</option></select></label>
      <p>{reasonCode === "UNSUITABLE_POSITION" ? "The artist can place this artwork in another position." : "This artwork will no longer be eligible for this exhibition."}</p>
      <label className="grid gap-1">Note to the artist<textarea className={selectClass} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <Button disabled={busy || !selected} onClick={remove}>Remove contribution</Button>
    </> : <p className="text-body-sm text-muted-foreground">No artist contributions to manage yet.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
