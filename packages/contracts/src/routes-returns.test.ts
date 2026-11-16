import { describe, expect, it } from "vitest";
import { ROUTES } from "./routes.ts";

const route = (path: string) => ROUTES.find((r) => r.method === "POST" && r.path === path);

describe("return routes in the registry", () => {
  it("asking for a return can be refused for a signed caller who is not the order's buyer (403), as well as 400, 401, 404 and 409", () => {
    expect(route("/v1/commerce/orders/{id}/returns")?.errorStatuses).toEqual([400, 401, 403, 404, 409]);
  });
  it("the admin's decision is an internal call with no per-user check, so it has no 403", () => {
    expect(route("/v1/commerce/orders/{id}/return-decision")?.errorStatuses).toEqual([400, 401, 404, 409]);
  });
});
