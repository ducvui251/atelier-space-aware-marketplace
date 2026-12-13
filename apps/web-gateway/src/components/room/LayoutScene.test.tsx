import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { Artwork, BuyerRoom, Placement } from "@/types";

vi.mock("next/image", () => ({ default: ({ src }: { src: string }) => <img src={src} alt="" /> }));
vi.mock("@/components/artwork/ArtworkImage", () => ({ ArtworkImage: ({ src }: { src: string }) => <img src={src} alt="" /> }));
import { LayoutScene } from "./LayoutScene";

beforeEach(() => vi.stubGlobal("React", React));

it("draws the room with the artwork where it was placed, not the artwork alone", () => {
  const html = renderToStaticMarkup(
    <LayoutScene
      room={{ name: "Living Room", imageUrl: "/room.jpg" } as BuyerRoom}
      placement={{ positionX: 30, positionY: 20, scale: 1 } as Placement}
      artwork={{ title: "Old Pat", imageUrl: "/art.jpg", orientation: "portrait" } as Artwork}
      sizes="300px"
    />,
  );
  expect(html.indexOf("/room.jpg")).toBeLessThan(html.indexOf("/art.jpg"));
  expect(html).toContain("left:30%");
  expect(html).toContain("top:20%");
});
