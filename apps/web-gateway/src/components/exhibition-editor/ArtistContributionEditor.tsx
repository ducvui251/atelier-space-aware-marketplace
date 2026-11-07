"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useProgress } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { gallerySlotTransform, getGroupExhibitionSlots, groupSlotWallId, GALLERY_ARTWORK_SLOTS, resolveContributionWallPlacement, type Artwork, type ContributionWallPlacement, type Exhibition, type ExhibitionPlacement } from "@atelier/contracts";
import { apiFetch } from "@/lib/client/api";
import { useApiResource, useAuth } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { ArtworkMesh } from "../spatial/ArtworkMesh";
import { GalleryPanelGeometry } from "../spatial/GalleryPanelGeometry";
import { ExhibitionLoading, SceneReady } from "../spatial/exhibition/ExhibitionLoading";
import { deriveRoofLoops } from "../spatial/roof-geometry";
import { FitzPaintingModeContext } from "../spatial/fitz-painting-mode";
import { useLiveExhibition } from "../exhibitions/use-live-exhibition";
import { ExhibitionEditorViewport } from "./ExhibitionEditorViewport";
import { contributionCameraPose } from "./contribution-camera";
import { exhibitionArtworksUrl } from "@/lib/exhibition-artworks";
import { createSceneFromExhibition, type EditorCameraPose } from "./editor-state";

type Draft = { slotId: string; wallPlacement?: ContributionWallPlacement; positionX: number; positionY: number; positionZ: number; rotationY: number; scale: number };

export function ArtistContributionEditor({ exhibition }: { exhibition: Exhibition }) {
  const router = useRouter();
  const [sceneReady, setSceneReady] = useState(false);
  const errorBaseline = useRef(useProgress.getState().errors.length);
  const loadingGallery = useProgress(state => state.active);
  const { currentUser } = useAuth();
  const ownArtworks = useApiResource<{ items: Artwork[] }>(exhibitionArtworksUrl(exhibition.contentKind));
  const { snapshot, connection, synchronized } = useLiveExhibition(exhibition.id, true, { status: exhibition.status, placements: [], placedArtworks: [] });
  const scene = useMemo(() => exhibition.scene ?? createSceneFromExhibition(exhibition), [exhibition]);
  const startingPose = useMemo(() => contributionCameraPose(scene, exhibition.roomTemplateId), [scene, exhibition.roomTemplateId]);
  const [levelId, setLevelId] = useState(startingPose.levelId);
  const level = scene.levels.find(level => level.id === levelId) ?? scene.levels[0];
  const camera = useRef<EditorCameraPose | null>(startingPose);
  const [artworkId, setArtworkId] = useState("");
  const [placementId, setPlacementId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  const eligible = (ownArtworks.data?.items ?? []).filter(artwork => artwork.artistId === currentUser?.artistId && artwork.verificationStatus === "verified" && (exhibition.contentKind === "ai" || !exhibition.themeStyle?.trim() || artwork.style.some(style => normalize(style) === normalize(exhibition.themeStyle ?? ""))));
  const artwork = eligible.find(artwork => artwork.id === artworkId);
  const placedArtworkIds = new Set(snapshot.placements.filter(placement => placement.contributorId === currentUser?.artistId).map(placement => placement.artworkId));
  const editable = snapshot.status === "artists" && connection === "live";
  const slots = useMemo(() => getGroupExhibitionSlots(exhibition.roomTemplateId, scene), [exhibition.roomTemplateId, scene]);
  const fixedFrames = !!GALLERY_ARTWORK_SLOTS[exhibition.roomTemplateId];
  useEffect(() => {
    if (draft && snapshot.placements.some(placement => placement.wallId === draft.slotId && placement.id !== placementId)) {
      setDraft(null); setMessage("Another artist filled this position. Choose another empty frame.");
    }
    if (placementId && !snapshot.placements.some(placement => placement.id === placementId)) {
      setDraft(null); setPlacementId(""); setMessage("This contribution was removed. The gallery has been updated.");
    }
  }, [snapshot.placements, draft, placementId]);
  const elevation = (wallId?: string) => scene.levels.find(level => level.id === scene.walls.find(wall => wall.id === groupSlotWallId(wallId))?.levelId)?.elevation ?? scene.levels[0]?.elevation ?? 0;
  function selectOwned(placement: ExhibitionPlacement) {
    setPlacementId(placement.id); setArtworkId(placement.artworkId);
    let wallPlacement: ContributionWallPlacement | undefined;
    const wall = scene.walls.find(wall => wall.id === groupSlotWallId(placement.wallId));
    if (!fixedFrames && wall) {
      const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1], length = Math.hypot(dx, dz);
      const angle = placement.rotationY * Math.PI / 180;
      wallPlacement = { wallId: wall.id, along: ((placement.positionX - wall.start[0]) * dx + (placement.positionZ - wall.start[1]) * dz) / length, height: placement.positionY, side: Math.sin(angle) * -dz + Math.cos(angle) * dx >= 0 ? "front" : "back" };
    }
    setDraft({ slotId: placement.wallId ?? "", ...placement, wallPlacement });
    setMessage("Your artwork selected. Choose another frame or wall position to move it.");
  }
  function selectSlot(slotId: string) {
    if (!editable || !artwork || busy) return;
    const occupied = snapshot.placements.find(placement => placement.wallId === slotId && placement.id !== placementId);
    if (occupied) { setMessage("That frame is occupied. Choose an empty frame."); return; }
    const slot = slots.find(slot => slot.id === slotId);
    if (slot) { setDraft({ slotId, ...gallerySlotTransform(slot) }); setMessage("Preview your artwork, then Save placement."); }
  }
  function chooseArtwork(item: Artwork) {
    const existing = snapshot.placements.find(placement => placement.artworkId === item.id && placement.contributorId === currentUser?.artistId);
    if (existing) { selectOwned(existing); return; }
    setArtworkId(item.id);
    if (!placementId) { setDraft(null); return; }
    if (draft?.wallPlacement) {
      try { setDraft({ ...draft, ...resolveContributionWallPlacement(scene, draft.wallPlacement, item) }); }
      catch (error) { setDraft(null); setMessage(error instanceof Error ? error.message : "Choose a new wall position."); }
    }
  }
  async function mutate(action: "place" | "withdraw") {
    if (busy || !editable) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch(`/api/exhibitions/${exhibition.id}/contributions`, { method: "POST", body: JSON.stringify(action === "withdraw" ? { action, placementId } : { action, artworkId, slotId: draft?.slotId, wallPlacement: draft?.wallPlacement, placementId: placementId || undefined }) });
      setDraft(null); setPlacementId(""); setMessage(action === "withdraw" ? "Artwork withdrawn." : "Placement saved.");
    } catch (error) { setDraft(null); setMessage(error instanceof Error ? error.message : "Could not save placement."); }
    finally { window.dispatchEvent(new CustomEvent("exhibition-contributions-changed", { detail: exhibition.id })); setBusy(false); }
  }
  if (!level) return <p>No exhibition space available.</p>;
  if (connection === "unavailable") return <p role="alert">This exhibition is no longer available to your account.</p>;
  return <div className="relative flex h-svh min-h-0 flex-col overflow-hidden bg-background">
    {!sceneReady && <ExhibitionLoading requireAllImages title={exhibition.title} complete={false} errorBaseline={errorBaseline.current} onExit={() => router.push("/exhibitions/manage")} />}
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3"><Link href="/exhibitions/manage" aria-label="Back to exhibitions" className="rounded-md px-2 py-1 text-xl text-muted-foreground hover:bg-muted">&larr;</Link><span className="h-5 w-px bg-border" /><h1 className="truncate text-sm font-semibold text-foreground">{exhibition.title}</h1><span className="hidden text-xs text-subdued sm:inline">Artist workspace</span></div>
      <div className="flex shrink-0 items-center gap-3"><span role="status" className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><span className={`size-1.5 rounded-full ${connection === "live" ? "bg-emerald-500" : "bg-amber-500"}`} />{connection === "live" ? "Live" : "Reconnecting..."}</span><Button size="sm" disabled={busy || !editable || !draft || !artwork} onClick={() => void mutate("place")}>{busy ? "Saving..." : "Save placement"}</Button></div>
    </header>
    <FitzPaintingModeContext.Provider value={true}>
      <ArtistWorkspaceLayout loading={loadingGallery}
        viewport={<ExhibitionEditorViewport showWorkspaceGrid={false} minCameraDistance={0.35} level={level} scene={scene} walls={scene.walls.filter(wall => wall.levelId === level.id)} doors={scene.doors ?? []} windows={scene.windows ?? []} stairs={scene.stairs ?? []} roofLoops={deriveRoofLoops(scene)} showCeilings={false} roomTemplateId={exhibition.roomTemplateId} style={scene.style} readOnly cameraPoseRef={camera} selectedWallId={null} onSelectWall={() => undefined} onGroundPointerDown={() => false} onGroundPointerUp={() => undefined} onGroundPointerCancel={() => undefined} onBeginWallEndpointDrag={() => undefined} onMoveWallEndpoint={() => undefined} onEndWallEndpointDrag={() => undefined}
          onWallPointerDown={(event, wall) => {
            if (fixedFrames || !editable || !artwork || busy || event.button !== 0 || event.altKey) return;
            event.stopPropagation();
            const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1], length = Math.hypot(dx, dz);
            const along = ((event.point.x - wall.start[0]) * dx + (event.point.z - wall.start[1]) * dz) / length;
            const side = (event.ray.origin.x - event.point.x) * -dz + (event.ray.origin.z - event.point.z) * dx >= 0 ? "front" : "back";
            const wallPlacement: ContributionWallPlacement = { wallId: wall.id, along, height: event.point.y - level.elevation, side };
            try { const transform = resolveContributionWallPlacement(scene, wallPlacement, artwork); setDraft({ slotId: transform.id, wallPlacement, ...transform }); setMessage("Preview your artwork, then Save placement."); }
            catch (error) { setMessage(error instanceof Error ? error.message : "Choose another position."); }
          }}
          sceneContent={<>
            <SceneReady requireAllImages dataReady={synchronized} onReady={() => setSceneReady(true)} errorBaseline={errorBaseline.current} />
            {fixedFrames && slots.map(slot => {
              const occupied = snapshot.placements.some(placement => placement.wallId === slot.id);
              if (occupied) return null;
              const t = gallerySlotTransform(slot);
              return <mesh key={slot.id} position={[t.positionX, t.positionY + elevation(slot.id), t.positionZ]} rotation={[t.rotationX * Math.PI / 180, t.rotationY * Math.PI / 180, t.rotationZ * Math.PI / 180]} onClick={event => { if (event.button !== 0 || event.altKey || event.delta > 3) return; event.stopPropagation(); selectSlot(slot.id); }}><GalleryPanelGeometry width={slot.width} height={slot.height} outline={slot.outline} /><meshBasicMaterial color={draft?.slotId === slot.id ? "#88bde4" : "#c9c5bc"} /></mesh>;
            })}
            {snapshot.placedArtworks.filter(({ placement }) => !draft || placement.id !== placementId).map(({ placement, artwork: placed }) => <ArtworkMesh key={placement.id} wallId={placement.wallId} position={[placement.positionX, placement.positionY + elevation(placement.wallId), placement.positionZ]} rotationY={placement.rotationY * Math.PI / 180} widthMeters={placed.widthCm / 100 * placement.scale} heightMeters={placed.heightCm / 100 * placement.scale} imageUrl={placed.imageUrl} selected={placement.id === placementId} onSelect={placement.contributorId === currentUser?.artistId && editable ? () => selectOwned(placement) : undefined} />)}
            {draft && artwork && <ArtworkMesh wallId={draft.slotId} position={[draft.positionX, draft.positionY + elevation(draft.wallPlacement?.wallId ?? draft.slotId), draft.positionZ]} rotationY={draft.rotationY * Math.PI / 180} widthMeters={artwork.widthCm / 100 * draft.scale} heightMeters={artwork.heightCm / 100 * draft.scale} imageUrl={artwork.imageUrl} selected />}
          </>} />}>
        <div className="flex h-full min-h-0 flex-col gap-3 p-4">
          <div><h2 className="font-medium text-foreground">Your contribution</h2><p className="mt-1 text-xs font-medium text-foreground">{exhibition.themeStyle?.trim() ? `Theme: ${exhibition.themeStyle}` : "Open theme: any of your verified artworks"}</p><p className="mt-2 text-xs leading-relaxed text-muted-foreground">Choose a verified artwork, then {fixedFrames ? "click an empty frame" : "click a wall position"}. You can select and move your own contributions. Other artists’ works are protected.</p></div>
          {!editable && <p role="status" className="rounded border p-3 text-sm">{snapshot.status !== "artists" ? "Artist contributions are closed." : "Wait for the live connection before editing."}</p>}
          {message && <p role="status" className="rounded-md bg-muted px-3 py-2 text-xs text-foreground">{message}</p>}
          <label className="flex items-center justify-between gap-3 text-xs text-muted-foreground">Floor<select className="h-8 min-w-0 rounded-md border border-border bg-background px-2 text-xs text-foreground" value={level.id} onChange={event => { camera.current = contributionCameraPose(scene, exhibition.roomTemplateId, event.target.value); setLevelId(event.target.value); }}>{scene.levels.map(level => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
          <div className="flex min-h-0 flex-1 flex-col border-t border-border pt-3"><h3 className="mb-3 shrink-0 text-xs font-semibold text-foreground">Your artworks <span className="font-normal text-subdued">({eligible.length})</span></h3>{ownArtworks.loading ? <p className="text-sm text-muted-foreground">Loading artworks…</p> : !eligible.length ? <p className="text-sm text-muted-foreground">No verified artworks matching this exhibition’s theme.</p> : <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1">{eligible.map(item => {
            const placed = placedArtworkIds.has(item.id);
            return <button key={item.id} disabled={!editable || busy} aria-pressed={artworkId === item.id} aria-label={`${item.title}, ${placed ? "placed in this exhibition; select to move or withdraw" : "available to place"}`} title={placed ? "Placed in this exhibition - select to move or withdraw" : "Available to place"} onClick={() => chooseArtwork(item)} className={`flex h-[68px] w-full min-w-0 items-center gap-3 rounded-lg border bg-background p-2 text-left transition-colors disabled:opacity-40 ${artworkId === item.id ? "border-foreground bg-muted ring-1 ring-foreground" : "border-border hover:border-border-strong"}`}>
              <span className={`relative size-11 shrink-0 rounded ${placed ? "ring-2 ring-emerald-500 ring-offset-1" : ""}`}><img src={item.imageUrl} alt="" loading="lazy" className="size-11 rounded bg-muted object-contain" />{placed && <span aria-hidden="true" className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-background"><Check className="size-3" strokeWidth={3} /></span>}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-foreground">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.widthCm} × {item.heightCm} cm</span></span>
            </button>;
          })}</div>}</div>
          {ownArtworks.error && <p role="alert">{ownArtworks.error}</p>}
          {placementId && <div className="grid gap-2"><Button variant="outline" disabled={!editable || busy} onClick={() => void mutate("withdraw")}>Withdraw my artwork</Button><Button variant="outline" onClick={() => { setPlacementId(""); setDraft(null); }}>Cancel selection</Button></div>}
        </div>
      </ArtistWorkspaceLayout>
    </FitzPaintingModeContext.Provider>
  </div>;
}

function ArtistWorkspaceLayout({ viewport, children, loading }: { viewport: ReactNode; children: ReactNode; loading: boolean }) {
  return <div className="grid min-h-0 flex-1 grid-rows-[minmax(200px,1fr)_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_320px] md:grid-rows-1">
    <main className="relative min-h-0 overflow-hidden bg-slate-200"><div className="absolute inset-0">{viewport}</div>{loading && <p role="status" className="on-canvas pointer-events-none absolute left-4 top-4 rounded-md bg-background/90 px-3 py-2 text-xs text-muted-foreground shadow-sm">Loading gallery…</p>}<div className="pointer-events-none absolute bottom-4 left-4 hidden rounded-md bg-black/55 px-3 py-2 text-[11px] text-white/90 lg:block">Right mouse + W/A/S/D to move | Alt + drag to look | Scroll to zoom</div></main>
    <aside className="min-h-0 overflow-hidden border-t border-border bg-muted md:border-l md:border-t-0">{children}</aside>
  </div>;
}
