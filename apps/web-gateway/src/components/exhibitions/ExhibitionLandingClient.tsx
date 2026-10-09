"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Exhibition } from "@atelier/contracts";
import { getExhibitionViewerSpawn } from "./exhibition-room-options";
import { resolveFocusSpawn, shouldAutoEnter } from "./explore-spawn";
import { PageContainer } from "@/components/layout/PageContainer";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Button } from "@/components/ui/button";
import { ExhibitionViewerLoader } from "@/components/spatial/ExhibitionViewerLoader";
import type { PlacedArtwork } from "@/components/spatial/exhibition/ExhibitionLiveScene";
import { displayableImageUrl } from "@/lib/image-hosts";
import { STAGE_ROOMS } from "@/lib/stage/stage-rooms";

const PHOTO = STAGE_ROOMS.find((r) => r.id === "exhibitions")!.image; // the exhibitions room still, as on /exhibitions

interface ExhibitionLandingClientProps {
  exhibition: Exhibition;
  creatorName: string;
  placedArtworks: PlacedArtwork[];
  focusArtworkId?: string;
  enter?: string | string[]; // ?enter=1 from the stage door
}

export function ExhibitionLandingClient({ exhibition, creatorName, placedArtworks, focusArtworkId, enter }: ExhibitionLandingClientProps) {
  const previewImageUrl = displayableImageUrl(placedArtworks[0]?.artwork.imageUrl ?? exhibition.scene?.imagePlacements?.[0]?.imageUrl);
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

  if (entered) {
    // Portalled out of the page: inside the glass sheet (its own stacking context) the footer would paint over the viewer.
    // z-45: over the sticky header (40), under dialogs (50) and the door's white-out (70).
    if (!mounted) return null;
    return createPortal(
      <div className="fixed inset-0 z-[45]">
        <ExhibitionViewerLoader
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
      <div className="glass-landing-bg landing-fade" aria-hidden="true">
        <picture>
          <source type="image/avif" srcSet={`${PHOTO}-1280.avif 1280w, ${PHOTO}-1920.avif 1920w`} sizes="100vw" />
          <img src={`${PHOTO}-1280.webp`} srcSet={`${PHOTO}-1280.webp 1280w, ${PHOTO}-1920.webp 1920w`} sizes="100vw" alt="" draggable={false} />
        </picture>
      </div>
    <PageContainer className="flex min-h-[70svh] items-center py-10">
      <div className="grid w-full gap-8 md:grid-cols-2 md:items-stretch">
        <div className="landing-rise bg-surface flex flex-col justify-center rounded-xl p-8 md:p-10" style={{ "--landing-delay": "150ms" } as React.CSSProperties}>
          <p className="eyebrow">Curated by {creatorName}</p>
          <h1 className="mt-2 font-display text-h1 text-foreground">{exhibition.title}</h1>
          {exhibition.description ? (
            <p className="mt-3 max-w-xl text-body text-muted-foreground">{exhibition.description}</p>
          ) : null}
          <p className="mt-4 text-body-sm text-muted-foreground">
            {artworkCount} {artworkCount === 1 ? "artwork" : "artworks"}
          </p>
          <Button size="lg" className="mt-6" onClick={() => setEntered(true)}>
            Enter Exhibition
          </Button>
        </div>
        <div className="landing-rise landing-wipe relative aspect-[4/3] overflow-hidden rounded-xl border border-border" style={{ "--landing-delay": "300ms" } as React.CSSProperties}>
          <ArtworkImage src={previewImageUrl} alt={exhibition.title} fill priority sizes="(min-width: 768px) 50vw, 100vw" />
        </div>
      </div>
    </PageContainer>
    </>
  );
}
