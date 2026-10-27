import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, review, find, wait } = vi.hoisted(() => ({ auth: vi.fn(), review: vi.fn(), find: vi.fn(), wait: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/verification.client", () => ({ reviewArtwork: review }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtwork: find }));
vi.mock("@/lib/server/await-projection", () => ({ awaitProjection: wait }));
import { POST } from "./route";

const admin = { id: "11111111-1111-4111-8111-111111111111", role: "admin" };
const call = (body: unknown) => POST(new NextRequest("http://localhost/api/admin/artworks/a1/review", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "a1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(admin);
  review.mockResolvedValue({ id: "a1", verificationStatus: "verified" });
  wait.mockResolvedValue(true);
});

it("refuses anyone who is not an admin", async () => {
  auth.mockResolvedValue(null);
  expect((await call({ status: "verified" })).status).toBe(401);
  auth.mockResolvedValue({ ...admin, role: "artist" });
  expect((await call({ status: "verified" })).status).toBe(403);
  expect(review).not.toHaveBeenCalled();
});

it("needs a valid status and a note when rejecting", async () => {
  expect((await call({ status: "maybe" })).status).toBe(400);
  expect((await call({ status: "rejected", note: "  " })).status).toBe(400);
  expect(review).not.toHaveBeenCalled();
});

it("waits until the artwork read model shows the decision before answering", async () => {
  const response = await call({ status: "verified" });
  expect(response.status).toBe(200);
  expect(wait).toHaveBeenCalledTimes(1);
  const [read, done] = wait.mock.calls[0];
  find.mockResolvedValue({ verificationStatus: "pending" });
  expect(done(await read())).toBe(false);
  find.mockResolvedValue({ verificationStatus: "verified" });
  expect(done(await read())).toBe(true);
  expect(find).toHaveBeenCalledWith("a1", expect.anything());
});

it("still answers 200 when the read model has not caught up in time", async () => {
  wait.mockResolvedValue(false);
  expect((await call({ status: "verified" })).status).toBe(200);
});

it("keeps the 409 answer when the review itself fails", async () => {
  review.mockRejectedValue(new Error("down"));
  expect((await call({ status: "verified" })).status).toBe(409);
  expect(wait).not.toHaveBeenCalled();
});
