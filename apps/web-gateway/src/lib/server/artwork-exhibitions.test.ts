import { expect, it, vi } from "vitest";
import { exhibitionsByArtwork } from "./artwork-exhibitions";

const status = (artworkId: string, refs: { slug: string; title: string; thumbnailUrl?: string }[]) => ({ artworkId, exhibition: refs[0] ?? null, exhibitions: refs });

it("maps every asked id to its exhibitions (slug and title only), [] when it hangs nowhere", async () => {
  const lookup = vi.fn().mockResolvedValue([status("a", [{ slug: "morning", title: "The Morning Room", thumbnailUrl: "/x.png" }, { slug: "round", title: "Round Gallery" }]), status("b", [])]);
  expect(await exhibitionsByArtwork(["a", "b", "c"], lookup)).toEqual({
    a: [{ slug: "morning", title: "The Morning Room" }, { slug: "round", title: "Round Gallery" }],
    b: [],
    c: [],
  });
  expect(lookup).toHaveBeenCalledWith(["a", "b", "c"]);
});

it("makes no call for an empty page", async () => {
  const lookup = vi.fn();
  expect(await exhibitionsByArtwork([], lookup)).toEqual({});
  expect(lookup).not.toHaveBeenCalled();
});

it("is undefined (unknown) when the lookup fails, never an empty answer that would read as not placed", async () => {
  expect(await exhibitionsByArtwork(["a"], vi.fn().mockRejectedValue(new Error("down")))).toBeUndefined();
});

it("gives up on a slow lookup instead of holding the dashboard", async () => {
  const slow = () => new Promise<never>(() => undefined);
  expect(await exhibitionsByArtwork(["a"], slow, 20)).toBeUndefined();
});

it("reads a placed work from the single `exhibition` field when `exhibitions` is missing (it is optional in the contract)", async () => {
  const lookup = vi.fn().mockResolvedValue([{ artworkId: "a", exhibition: { slug: "morning", title: "The Morning Room" } }]);
  expect(await exhibitionsByArtwork(["a"], lookup)).toEqual({ a: [{ slug: "morning", title: "The Morning Room" }] });
});
