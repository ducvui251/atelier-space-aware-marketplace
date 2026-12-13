"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { isGroupExhibition, type Exhibition, type ExhibitionPlacement } from "@atelier/contracts";
import { getExhibitionRoomOption, getExhibitionViewerSpawn } from "./exhibition-room-options";
import { useAuth } from "@/lib/client/hooks";
import { resolveFocusSpawn, shouldAutoEnter } from "./explore-spawn";
import { PageContainer } from "@/components/layout/PageContainer";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Button } from "@/components/ui/button";
import { ExhibitionViewerLoader } from "@/components/spatial/ExhibitionViewerLoader";
import type { PlacedArtwork } from "@/components/spatial/exhibition/ExhibitionLiveScene";
import { displayableImageUrl } from "@/lib/image-hosts";
import { GlassBackdrop } from "@/components/stage/GlassBackdrop";
import { PublicContributions } from "./PublicContributions";
import { useLiveExhibition } from "./use-live-exhibition";
import { entryActions, entryStore, OPEN_MS } from "@/lib/entry/entry-store";
import { roomStillUrl } from "@/lib/entry/room-still";

interface ExhibitionLandingClientProps {
  exhibition: Exhibition;
  placements?: ExhibitionPlacement[];
  creatorName: string;
  placedArtworks: PlacedArtwork[];
  focusArtworkId?: string;
  enter?: string | string[]; // ?enter=1 from the stage door
}

export function ExhibitionLandingClient({ exhibition: initialExhibition, placements: initialPlacements, creatorName, placedArtworks: initialArtworks, focusArtworkId, enter }: ExhibitionLandingClientProps) {
  const { snapshot, connection } = useLiveExhibition(initialExhibition.id, isGroupExhibition(initialExhibition.type), {
    status: initialExhibition.status, placements: initialPlacements ?? initialArtworks.map(work => work.placement), placedArtworks: initialArtworks,
  });
  const exhibition = { ...initialExhibition, status: snapshot.status };
  const placements = snapshot.placements;
  const placedArtworks = snapshot.placedArtworks;
  const { currentUser } = useAuth();
  const thumbnail = getExhibitionRoomOption(exhibition.roomTemplateId)?.thumbnailFile;
  const previewImageUrl = displayableImageUrl(placedArtworks[0]?.artwork.imageUrl ?? exhibition.scene?.imagePlacements?.[0]?.imageUrl) || (thumbnail ? `/pre-made-models/${thumbnail}` : "");
  const artworkCount = placedArtworks.length + (exhibition.scene?.imagePlacements?.length ?? 0);
  const normalSpawn = exhibition.scene ? getExhibitionViewerSpawn(exhibition.scene, exhibition.roomTemplateId) : undefined;
  const findLevel = (levelId: string | undefined) => exhibition.scene?.levels.find((level) => level.id === levelId) ?? exhibition.scene?.levels[0];
  // Deep link (?artwork=<id>): enter straight at that artwork once; "Exit" clears it so later entries use the normal spawn.
  // The stage door (?enter=1) enters the same way at the normal spawn.
  const focusSpawn = resolveFocusSpawn(placedArtworks, focusArtworkId, exhibition.scene, findLevel(normalSpawn?.levelId ?? exhibition.scene?.activeLevelId)?.id);
  const [focused, setFocused] = useState(Boolean(focusSpawn));
  const [entered, setEntered] = useState(shouldAutoEnter(focusSpawn, enter));
  const [mounted, setMounted] = useState(false); // the viewer is portalled to <body>, which the server cannot render
  useEffect(() => setMounted(true), []);
  // Building the 3D scene blocks the main thread, which stalls the walk-in picture's opening animation for seconds. So during a walk-in
  // the viewer mounts only once the picture has finished opening; a direct visit (no walk-in) has nothing to wait for.
  const entry = useSyncExternalStore(entryStore.subscribe, entryStore.getSnapshot, entryStore.getServerSnapshot);
  const [opened, setOpened] = useState(() => !entryStore.getSnapshot().active);
  useEffect(() => {
    const wait = entry.active ? entry.beganAt + (matchMedia("(prefers-reduced-motion: reduce)").matches ? 150 : OPEN_MS + 100) - Date.now() : 0;
    if (wait <= 0) { setOpened(true); return; }
    setOpened(false);
    const timer = window.setTimeout(() => setOpened(true), wait);
    return () => window.clearTimeout(timer);
  }, [entry.active, entry.key, entry.beganAt]);
  // A walk-in that lands on a page with no room to enter (nothing to auto-enter) lets its picture go and shows the page.
  useEffect(() => { if (!entered || connection === "unavailable") entryActions.end(); }, [entered, connection]);
  const viewerSpawn = focused ? focusSpawn : normalSpawn;
  const activeLevel = findLevel(viewerSpawn?.levelId ?? exhibition.scene?.activeLevelId);
  const sceneWalls = activeLevel
    ? exhibition.scene?.walls
        .filter((wall) => wall.levelId === activeLevel.id)
    : undefined;
  const wallSegments = exhibition.scene ? sceneWalls : exhibition.wallSegments;
  const sceneDoors = activeLevel
    ? exhibition.scene?.doors?.filter((door) => door.levelId === activeLevel.id)
    : undefined;
  const sceneWindows = activeLevel
    ? exhibition.scene?.windows?.filter((window) => window.levelId === activeLevel.id)
    : undefined;
  const sceneStairs = activeLevel
    ? exhibition.scene?.stairs?.filter((stair) => stair.levelId === activeLevel.id)
    : undefined;
  const roomWidth = activeLevel?.floor.width ?? exhibition.roomWidth;
  const roomDepth = activeLevel?.floor.depth ?? exhibition.roomDepth;

  if (isGroupExhibition(initialExhibition.type) && connection === "unavailable") return <PageContainer className="py-12"><p role="alert">This exhibition is no longer available to your account. Return to the exhibitions page to explore other galleries.</p></PageContainer>;

  // "Enter Exhibition" here walks in like the cards do (the room's picture grows from this page's picture), instead of the old loading card.
  const enterRoom = () => {
    const box = document.querySelector("[data-entry-image]")?.getBoundingClientRect();
    entryActions.begin({
      href: `${location.pathname}${location.search}`,
      title: exhibition.title,
      imageUrl: roomStillUrl(thumbnail),
      count: artworkCount,
      placeholderUrl: document.querySelector("[data-entry-image] img")?.getAttribute("src") || undefined,
      from: box ? { left: box.left, top: box.top, width: box.width, height: box.height } : null,
      escape: () => setEntered(false),
    });
    setEntered(true); // the viewer itself waits for the picture to finish opening (see `opened` above)
  };

  if (entered) {
    // Portalled out of the page: inside the glass sheet (its own stacking context) the footer would paint over the viewer.
    // z-45: over the sticky header (40), under dialogs (50) and the door's white-out (70).
    if (!mounted || !opened) return null;
    return createPortal(
      <div className="fixed inset-0 z-[45]">
        {isGroupExhibition(exhibition.type) && <p role="status" className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-xs text-white">{connection === "reconnecting" ? "Reconnecting — gallery updates paused" : "Live gallery · updates automatically"}</p>}
        <ExhibitionViewerLoader
          publicExhibition={isGroupExhibition(exhibition.type)}
          scene={exhibition.scene}
          title={exhibition.title}
          roomTemplateId={exhibition.roomTemplateId}
          roomWidth={roomWidth}
          roomDepth={roomDepth}
          viewerSpawn={viewerSpawn}
          levelElevation={activeLevel?.elevation ?? 0}
          levelId={activeLevel?.id}
          wallColor={exhibition.wallColor}
          wallSegments={wallSegments}
          doors={sceneDoors}
          windows={sceneWindows}
          stairs={sceneStairs}
          style={exhibition.scene?.style}
          imagePlacements={exhibition.scene?.imagePlacements}
          guidedPaths={exhibition.scene?.guidedPaths?.filter((path) => path.levelId === activeLevel?.id)}
          placedArtworks={placedArtworks}
          onExit={() => {
            setEntered(false);
            setFocused(false);
          }}
        />
      </div>,
      document.body,
    );
  }

  return (
    <>
      {/* the same room photo as the Exhibitions tab, softened and dimmed behind the glass (header and footer turn to glass with it) */}
      <GlassBackdrop photo="exhibitions" className="landing-fade" />
    <PageContainer className="flex min-h-[70svh] flex-col justify-center py-10">
      <Link href="/exhibitions" className="focus-ring relative mb-4 self-start rounded-md text-body-sm text-muted-foreground transition-colors hover:text-foreground">← Exhibitions</Link>
      <div className="grid w-full gap-8 md:grid-cols-2 md:items-stretch">
        <div className="landing-rise bg-surface flex flex-col justify-center rounded-xl p-8 md:p-10" style={{ "--landing-delay": "150ms" } as React.CSSProperties}>
          <p className="eyebrow">{isGroupExhibition(exhibition.type) ? "Group Exhibition · Hosted by" : "Curated by"} {creatorName}</p>
          <h1 className="mt-2 font-display text-h1 text-foreground">{exhibition.title}</h1>
          {exhibition.description ? (
            <p className="mt-3 max-w-xl text-body text-muted-foreground">{exhibition.description}</p>
          ) : null}
          <p className="mt-4 text-body-sm text-muted-foreground">
            {artworkCount} {artworkCount === 1 ? "artwork" : "artworks"}
          </p>
          <Button size="lg" className="mt-6" onClick={enterRoom}>
            Enter Exhibition
          </Button>
          {isGroupExhibition(exhibition.type) && <div className="mt-6 border-t border-border pt-5">
            {exhibition.themeStyle?.trim() ? <p className="text-body-sm font-medium">Theme: {exhibition.themeStyle}</p> : null}
            <p className="mt-1 text-body-sm text-muted-foreground">{exhibition.status === "artists" ? `${Math.max(0, (exhibition.totalSlots ?? 0) - (placements?.length ?? artworkCount))} positions available · Open for verified artists` : "Open to everyone · Artist contributions closed"}</p>
            {exhibition.status === "artists" && currentUser?.role === "artist" && <Button asChild variant="outline" className="mt-4"><Link href={`/exhibitions/contribute/${exhibition.id}`}>Edit</Link></Button>}
            {currentUser?.role === "admin" && <details className="group mt-4 rounded-lg border border-border bg-surface p-4">
              <summary className="focus-ring cursor-pointer font-medium">{currentUser?.role === "admin" ? "Manage artist contributions" : "Participate in this exhibition"}</summary>
              <p className="mt-3 text-body-sm text-muted-foreground">Choose a verified artwork matching the theme and an available position. Enter the gallery to explore its layout first.</p>
              <PublicContributions exhibition={exhibition} placements={placements ?? placedArtworks.map(work => work.placement)} artworkTitles={new Map(placedArtworks.map(({ artwork }) => [artwork.id, artwork.title]))} />
            </details>}
          </div>}
        </div>
        <div data-entry-image className="landing-rise landing-wipe relative aspect-[4/3] overflow-hidden rounded-xl border border-border" style={{ "--landing-delay": "300ms" } as React.CSSProperties}>
          <ArtworkImage src={previewImageUrl} alt={exhibition.title} fill priority sizes="(min-width: 768px) 50vw, 100vw" />
        </div>
      </div>
    </PageContainer>
    </>
  );
}
