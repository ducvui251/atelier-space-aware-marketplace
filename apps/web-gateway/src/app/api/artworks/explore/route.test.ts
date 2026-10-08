import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getExploreStatus = vi.fn();
vi.mock("@/lib/gateway/clients/explore.client", () => ({ getExploreStatus: (ids: string[]) => getExploreStatus(ids) }));

import { GET } from "./route";

const call = (qs: string) => GET(new NextRequest(`http://x/api/artworks/explore${qs}`));

describe("GET /api/artworks/explore", () => {
  beforeEach(() => { getExploreStatus.mockReset(); });

  it("returns { items: [] } with 200 when the lookup throws", async () => {
    getExploreStatus.mockRejectedValue(new Error("boom"));
    const res = await call(`?ids=${randomUUID()}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [] });
  });

  it("returns { items: [] } with 200 for a missing or non-uuid ids value without calling the service", async () => {
    for (const qs of ["", "?ids=", "?ids=nope"]) {
      const res = await call(qs);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ items: [] });
    }
    expect(getExploreStatus).not.toHaveBeenCalled();
  });

  it("passes valid ids through and returns the service items", async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const items = [{ artworkId: a, exhibition: { slug: "s", title: "T" } }];
    getExploreStatus.mockResolvedValue(items);
    const res = await call(`?ids=${a},${b}`);
    expect(getExploreStatus).toHaveBeenCalledWith([a, b]);
    expect(await res.json()).toEqual({ items });
  });
});
