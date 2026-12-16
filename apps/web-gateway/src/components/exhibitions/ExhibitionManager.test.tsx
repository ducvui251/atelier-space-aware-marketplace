import { beforeEach, expect, it, vi } from "vitest";
import * as React from "react";
import { CreateExhibitionBuilderRequestSchema } from "@atelier/contracts";

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), push: vi.fn(), items: [] as unknown[], invites: [] as unknown[], tab: "own", user: { role: "artist", artistId: "a" } as Record<string, unknown> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/ui/button", () => ({ Button: "button" }));
vi.mock("@/components/ui/empty-state", () => ({ EmptyState: "div" }));
vi.mock("@/components/ui/skeleton", () => ({ Skeleton: "div" }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value === "own" ? mocks.tab : value, vi.fn()],
}));
vi.mock("@/lib/client/api", () => ({ apiFetch: mocks.apiFetch, ApiError: Error }));
vi.mock("@/lib/client/hooks", () => ({ useAuth: () => ({ currentUser: mocks.user }), useApiResource: (url: string) => ({ data: { items: url?.endsWith("/invitations") ? mocks.invites : mocks.items }, loading: false, refresh: vi.fn() }) }));

import { ExhibitionMusicButton } from "@/components/admin/ExhibitionMusicButton";
import { ExhibitionManager } from "./ExhibitionManager";
import { SegmentedSwitch } from "@/components/ui/segmented-switch";
import { CreateExhibitionChoice } from "./CreateExhibitionChoice";

/** The dialog's choice element, whose `onCreate` the second step ("Normal" or "AI") calls. */
function choiceProps(node: unknown) {
  const [choice] = elementsOf(node, CreateExhibitionChoice) as { props: { onCreate: (type: string, content: string) => unknown } }[];
  return choice.props;
}

/** Creating a normal curated exhibition, as the dialog does once the artist has picked both steps. */
function curatedOption(node: unknown): { props: { onClick: () => unknown } } {
  return { props: { onClick: () => choiceProps(node).onCreate("individual", "regular") } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  mocks.tab = "own";
  mocks.invites = [];
  mocks.user = { role: "artist", artistId: "a" };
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

it("creates an AI curated draft that is filled by hand", async () => {
  mocks.apiFetch.mockResolvedValue({ id: "ai-draft" });
  await choiceProps(ExhibitionManager()).onCreate("individual", "ai");
  const body = JSON.parse(mocks.apiFetch.mock.calls[0][1].body);
  expect(body).toMatchObject({ type: "individual", contentKind: "ai", fillMode: "manual", title: "Untitled AI exhibition" });
  await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/ai-draft"));
});

it("creates a normal themed group draft for an artist and opens its editor", async () => {
  mocks.apiFetch.mockResolvedValue({ id: "group-draft" });
  await choiceProps(ExhibitionManager()).onCreate("private", "regular");
  expect(JSON.parse(mocks.apiFetch.mock.calls[0][1].body)).toMatchObject({ type: "private", title: "Untitled group exhibition" });
  expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/group-draft");
});

it("creates an AI group draft as an open call for an admin", async () => {
  mocks.user = { ...mocks.user, role: "admin" };
  mocks.apiFetch.mockResolvedValue({ id: "ai-group" });
  await choiceProps(ExhibitionManager()).onCreate("public", "ai");
  expect(JSON.parse(mocks.apiFetch.mock.calls[0][1].body)).toMatchObject({ type: "public", contentKind: "ai", fillMode: "open_call" });
  expect(mocks.push).toHaveBeenCalledWith("/exhibitions/manage/ai-group");
});

it("asks for the kind first and offers normal and AI group exhibitions", () => {
  const noop = () => undefined;
  const props = { creating: false, onPickType: noop, onCreate: noop };
  const labels = (node: unknown) => (elementsOf(node, "button") as { props: { disabled?: boolean; children: unknown } }[]);
  expect(labels(CreateExhibitionChoice({ ...props, pendingType: null }))).toHaveLength(2);
  const curated = labels(CreateExhibitionChoice({ ...props, pendingType: "individual" }));
  expect(curated.slice(0, 2).map(button => button.props.disabled)).toEqual([false, false]);
  const group = labels(CreateExhibitionChoice({ ...props, pendingType: "public" }));
  expect(group.slice(0, 2).map(button => button.props.disabled)).toEqual([false, false]);
});

it("offers artists an invite-only group with normal or AI artworks", () => {
  const onPickType = vi.fn();
  const onCreate = vi.fn();
  const props = { creating: false, artistOwned: true, onPickType, onCreate };
  const buttons = (pendingType: null | "private") =>
    elementsOf(CreateExhibitionChoice({ ...props, pendingType }), "button") as { props: { onClick: () => void } }[];
  expect(buttons(null)).toHaveLength(2);
  buttons(null)[1].props.onClick();
  expect(onPickType).toHaveBeenCalledWith("private");
  expect(buttons("private")).toHaveLength(2);
  buttons("private")[0].props.onClick();
  expect(onCreate).toHaveBeenCalledWith("private", "regular");
  buttons("private")[1].props.onClick();
  expect(onCreate).toHaveBeenCalledWith("private", "ai");
});

/** Every React element in a rendered tree whose type is `type`. */
function elementsOf(node: unknown, type: unknown): unknown[] {
  const found: unknown[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const element = value as { type?: unknown; props?: { children?: unknown } };
    if (element.type === type) found.push(element);
    walk(element.props?.children);
  };
  walk(node);
  return found;
}

const room = (id: string, type: string, creatorId: string) => ({ id, title: id, slug: id, status: "draft", type, creatorId, creatorType: creatorId === "admin" ? "admin" : "artist", artworkCount: 0 });

it("puts a Music button on each exhibition the artist can set music for, outside the editor", () => {
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("mine", "individual", "a"), room("my-group", "private", "a"), room("my-themed-group", "public", "a"), room("admin-group", "public", "admin"), room("theirs", "private", "host")];
  const ids = () => (elementsOf(ExhibitionManager(), ExhibitionMusicButton) as { props: { exhibition: { id: string } } }[]).map((button) => button.props.exhibition.id);
  expect(ids()).toEqual(["mine"]);
  mocks.tab = "group";
  expect(ids()).toEqual(["my-group", "my-themed-group"]);
});

it("gives an admin the Music button on every exhibition", () => {
  mocks.user = { role: "admin" };
  mocks.items = [room("one", "individual", "a"), room("two", "public", "admin")];
  // An admin has no tabs: both kinds stay in one list.
  expect(elementsOf(ExhibitionManager(), ExhibitionMusicButton)).toHaveLength(2);
});

/** The "Leave group" buttons in a rendered manager. */
function leaveButtons(tree: unknown) {
  return (elementsOf(tree, "button") as { props: { children?: unknown; onClick: () => Promise<void> } }[])
    .filter((button) => button.props.children === "Leave group");
}

it("TC42: shows Leave group on a private room to a member who is not its host", () => {
  mocks.tab = "group";
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("theirs", "private", "host")];
  expect(leaveButtons(ExhibitionManager())).toHaveLength(1);
});

it("TC42: shows no Leave group to the host, nor on a room that is not private", () => {
  mocks.tab = "group";
  mocks.user = { role: "artist", artistId: "host" };
  mocks.items = [room("theirs", "private", "host")];
  expect(leaveButtons(ExhibitionManager())).toHaveLength(0);
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("admin-group", "public", "admin"), room("mine", "private", "a")];
  expect(leaveButtons(ExhibitionManager())).toHaveLength(0);
});

it("TC42: a confirmed Leave group deletes the artist's own membership", async () => {
  mocks.tab = "group";
  const confirm = vi.fn(() => true);
  vi.stubGlobal("window", { confirm });
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("theirs", "private", "host")];
  await leaveButtons(ExhibitionManager())[0].props.onClick();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(mocks.apiFetch.mock.calls).toEqual([["/api/exhibitions/theirs/members/a", { method: "DELETE" }]]);
});

it("TC42: a cancelled Leave group sends nothing", async () => {
  mocks.tab = "group";
  const confirm = vi.fn(() => false);
  vi.stubGlobal("window", { confirm });
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("theirs", "private", "host")];
  await leaveButtons(ExhibitionManager())[0].props.onClick();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(mocks.apiFetch).not.toHaveBeenCalled();
});

it("gives an artist two tabs with their counts, and an admin none", () => {
  mocks.user = { role: "artist", artistId: "a" };
  mocks.items = [room("mine", "individual", "a"), room("open", "public", "admin")];
  mocks.invites = [{ exhibition: { id: "inv", title: "Invited room" }, hostName: "Host" }];
  const [tabs] = elementsOf(ExhibitionManager(), SegmentedSwitch) as { props: { options: { label: string; badge: number }[] } }[];
  expect(tabs.props.options.map((option) => [option.label, option.badge])).toEqual([["Your exhibitions", 1], ["Group exhibitions", 2]]);
  mocks.user = { role: "admin" };
  expect(elementsOf(ExhibitionManager(), SegmentedSwitch)).toHaveLength(0);
});

/** The first element in a rendered tree whose props include `name` equal to `value`. */
function elementWith(node: unknown, name: string, value: unknown): { props: { children?: unknown } } | undefined {
  let found: { props: { children?: unknown } } | undefined;
  const walk = (child: unknown) => {
    if (found) return;
    if (Array.isArray(child)) return child.forEach(walk);
    if (!child || typeof child !== "object") return;
    const element = child as { props?: Record<string, unknown> & { children?: unknown } };
    if (element.props?.[name] === value) found = element as { props: { children?: unknown } };
    else walk(element.props?.children);
  };
  walk(node);
  return found;
}

it("shows a red count on the Invitations button when the artist has unanswered invitations", () => {
  mocks.user = { role: "artist", artistId: "a" };
  mocks.invites = [{ exhibition: { id: "i1", title: "One" }, hostName: "H" }, { exhibition: { id: "i2", title: "Two" }, hostName: "H" }];
  const badge = elementWith(ExhibitionManager(), "data-testid", "invitations-badge");
  expect(badge?.props.children).toBe(2);
});

it("shows no count when there are no invitations, and none to an admin", () => {
  mocks.user = { role: "artist", artistId: "a" };
  mocks.invites = [];
  expect(elementWith(ExhibitionManager(), "data-testid", "invitations-badge")).toBeUndefined();
  mocks.user = { role: "admin" };
  mocks.invites = [{ exhibition: { id: "i1", title: "One" }, hostName: "H" }];
  expect(elementWith(ExhibitionManager(), "data-testid", "invitations-badge")).toBeUndefined();
});
