import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import type { Artwork } from "@/types";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, vi.fn()],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/client/hooks", () => ({
  useApiResource: () => ({
    data: { items: [{ artworkId: "art-1", exhibition: { slug: "vr", title: "VR" } }] },
    loading: false,
    error: null,
  }),
}));

import { ExploreSwitch } from "./ExploreSwitch";

const artwork = { id: "art-1" } as Artwork;

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("React", React); });

it("two rapid flips call router.push once with /exhibitions/vr?artwork=<id>", () => {
  // Refs are mocked as one shared object per call; reuse a single rendered button.
  const button = ExploreSwitch({ artwork })!;
  button.props.onClick();
  button.props.onClick();
  expect(mocks.push).toHaveBeenCalledTimes(1);
  expect(mocks.push).toHaveBeenCalledWith("/exhibitions/vr?artwork=art-1");
});
