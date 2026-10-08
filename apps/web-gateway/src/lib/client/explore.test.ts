import { expect, it, vi } from "vitest";

vi.mock("@/lib/client/hooks", () => ({ useApiResource: () => ({ data: null }) }));

import { exploreLinks } from "./explore";

it("exploreLinks keeps only items with an exhibition", () => {
  expect(
    exploreLinks([
      { artworkId: "a", exhibition: { slug: "show", title: "Show" } },
      { artworkId: "b", exhibition: null },
    ]),
  ).toEqual({ a: { slug: "show" } });
});
