"use client";

import dynamic from "next/dynamic";
import type { PlacedArtwork } from "./exhibition/ExhibitionLiveScene";
import type { ExhibitionViewerSpawn, ExhibitionSceneDoor, ExhibitionSceneGuidedPath, ExhibitionSceneImagePlacement, ExhibitionSceneStair, ExhibitionSceneStyle, ExhibitionSceneWindow, SceneWall } from "@atelier/contracts";

const ExhibitionViewer = dynamic(
  () => import("./ExhibitionViewer").then((mod) => mod.ExhibitionViewer),
  { ssr: false },
);

interface ExhibitionViewerLoaderProps {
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

export function ExhibitionViewerLoader(props: ExhibitionViewerLoaderProps) {
  return <ExhibitionViewer {...props} />;
}
