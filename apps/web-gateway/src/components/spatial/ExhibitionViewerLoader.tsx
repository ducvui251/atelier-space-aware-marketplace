"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import type { PlacedArtwork } from "./exhibition/ExhibitionLiveScene";
import { ExhibitionLoading } from "./exhibition/ExhibitionLoading";
import type { ExhibitionSceneDocument, ExhibitionViewerSpawn, ExhibitionSceneDoor, ExhibitionSceneGuidedPath, ExhibitionSceneImagePlacement, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";

const ExhibitionViewer = dynamic(
  () => import("./ExhibitionViewer").then((mod) => mod.ExhibitionViewer),
  { ssr: false },
);

interface ExhibitionViewerLoaderProps {
  publicExhibition?: boolean;
  scene?: ExhibitionSceneDocument;
  viewerSpawn?: ExhibitionViewerSpawn;
  title: string;
  roomTemplateId?: string;
  roomWidth?: number;
  roomDepth?: number;
  levelElevation?: number;
  levelId?: string;
  wallColor?: string;
  wallSegments?: SceneWall[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  style?: ExhibitionSceneStyle;
  imagePlacements?: ExhibitionSceneImagePlacement[];
  guidedPaths?: ExhibitionSceneGuidedPath[];
  placedArtworks: PlacedArtwork[];
  onExit: () => void;
}

/**
 * While the viewer code downloads (before the viewer can show its own loading card) show the same
 * loading card, so "Enter Exhibition" never leaves a blank page, even for heavy rooms.
 */
export function ExhibitionViewerLoader(props: ExhibitionViewerLoaderProps) {
  return (
    <Suspense fallback={<ExhibitionLoading title={props.title} complete={false} onExit={props.onExit} />}>
      <ExhibitionViewer {...props} />
    </Suspense>
  );
}
