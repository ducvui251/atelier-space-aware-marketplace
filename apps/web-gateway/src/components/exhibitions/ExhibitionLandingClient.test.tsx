import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Exhibition } from "@atelier/contracts";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => ({ currentUser: null }) }));
vi.mock("@/components/artwork/ArtworkImage", () => ({ ArtworkImage: () => null }));
vi.mock("@/components/stage/GlassBackdrop", () => ({ GlassBackdrop: () => null }));
vi.mock("@/components/spatial/ExhibitionViewerLoader", () => ({ ExhibitionViewerLoader: () => null }));
vi.mock("./PublicContributions", () => ({ PublicContributions: () => null }));

import { ExhibitionLandingClient } from "./ExhibitionLandingClient";

beforeEach(() => { vi.stubGlobal("React", React); });

const exhibition = { id: "ex-1", type: "private", status: "published", title: "Quiet Rooms", roomTemplateId: "none", roomWidth: 10, roomDepth: 10 } as unknown as Exhibition;

it("links back to the exhibitions list before entering", () => {
  const html = renderToStaticMarkup(<ExhibitionLandingClient exhibition={exhibition} creatorName="Ada" placedArtworks={[]} />);
  expect(html).toMatch(/<a [^>]*href="\/exhibitions"[^>]*>← Exhibitions<\/a>/);
});
