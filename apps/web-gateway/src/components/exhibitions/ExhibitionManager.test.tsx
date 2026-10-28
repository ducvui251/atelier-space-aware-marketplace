import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { CreateExhibitionBuilderRequestSchema } from "@atelier/contracts";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/ui/button", () => ({ Button: "button" }));
vi.mock("@/components/ui/empty-state", () => ({ EmptyState: "div" }));
vi.mock("@/components/ui/skeleton", () => ({ Skeleton: "div" }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, vi.fn()],
}));
vi.mock("@/lib/client/api", () => ({ apiFetch: mocks.apiFetch, ApiError: Error }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => ({ currentUser: { role: "artist" } }), useApiResource: () => ({ data: { items: [] }, loading: false, refresh: vi.fn() }) }));

import { ExhibitionManager } from "./ExhibitionManager";

/** The curated option in the "New exhibition" dialog (every creator now chooses a kind first). */
function curatedOption(node: unknown): { props: { onClick: () => unknown } } {
  const found: unknown[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const element = value as { key?: string; props?: { children?: unknown } };
    if (element.key === "individual") found.push(element);
    walk(element.props?.children);
  };
  walk(node);
  return found[0] as { props: { onClick: () => unknown } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
});

it("creates one valid draft for repeated clicks and opens its editor", async () => {
  let resolve!: (value: unknown) => void;
  mocks.apiFetch.mockReturnValue(new Promise((done) => { resolve = done; }));
  const tree = ExhibitionManager();
  const button = curatedOption(tree);
  button.props.onClick();
  button.props.onClick();
  expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  const [url, options] = mocks.apiFetch.mock.calls[0];
  expect(url).toBe("/api/exhibitions");
  expect(options.method).toBe("POST");
  const draft = CreateExhibitionBuilderRequestSchema.parse(JSON.parse(options.body));
  expect(draft.title).toBe("Untitled exhibition");
  expect(draft.slug).toMatch(/^draft-/);
  expect(draft.scene).toMatchObject({
    version: 1,
    activeLevelId: "ground-level",
    levels: [{ id: "ground-level", elevation: 0, floor: { width: 50, depth: 50 } }],
    walls: [],
  });
  resolve({ id: "new-draft" });
  await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/new-draft"));
});

it("allows retry after creation fails", async () => {
  mocks.apiFetch.mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ id: "retry-draft" });
  const button = curatedOption(ExhibitionManager());
  await button.props.onClick();
  await button.props.onClick();
  await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/retry-draft"));
  expect(mocks.apiFetch).toHaveBeenCalledTimes(2);
});
