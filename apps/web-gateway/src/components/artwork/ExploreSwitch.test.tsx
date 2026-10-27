import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Artwork } from "@/types";

const state = vi.hoisted(() => ({ result: {} as Record<string, unknown> }));
vi.mock("@/lib/client/hooks", () => ({ useApiResource: () => state.result }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ExploreSwitch } from "./ExploreSwitch";

const artwork = { id: "art-1" } as Artwork;
const render = () => renderToStaticMarkup(<ExploreSwitch artwork={artwork} />);
const found = { data: { items: [{ artworkId: "art-1", exhibition: { slug: "vr", title: "VR" } }] }, loading: false, error: null };

beforeEach(() => { vi.stubGlobal("React", React); state.result = found; });

it("renders nothing while the lookup is loading", () => {
  state.result = { data: null, loading: true, error: null };
  expect(render()).toBe("");
});

it("renders nothing when the artwork has no exhibition", () => {
  state.result = { data: { items: [{ artworkId: "art-1", exhibition: null }] }, loading: false, error: null };
  expect(render()).toBe("");
});

it("renders nothing when the lookup data belongs to another artwork", () => {
  state.result = { data: { items: [{ artworkId: "art-2", exhibition: { slug: "vr", title: "VR" } }] }, loading: false, error: null };
  expect(render()).toBe("");
});

it("renders nothing when the lookup errors", () => {
  state.result = { data: null, loading: false, error: new Error("boom") };
  expect(render()).toBe("");
});

it('renders a aria-haspopup="dialog" with data-state="closed" and the text "Explore more" when it has an exhibition', () => {
  const out = render();
  expect(out).toContain('aria-haspopup="dialog"');
  expect(out).toContain('data-state="closed"');
  expect(out).toContain("Explore more");
});

it("is rendered for a guest (no user needed)", () => {
  expect(render()).toContain('aria-haspopup="dialog"');
});


it("offers a chooser with the total number of containing exhibitions", () => {
  state.result = { data: { items: [{ artworkId: "art-1", exhibition: { slug: "one", title: "One" }, exhibitions: [{ slug: "one", title: "One" }, { slug: "two", title: "Two" }] }] } };
  const out = render();
  expect(out).toContain('aria-haspopup="dialog"');
  expect(out).toContain('(2)');
  expect(out).not.toContain('role="switch"');
});
