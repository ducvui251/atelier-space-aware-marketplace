import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, review, find, wait } = vi.hoisted(() => ({ auth: vi.fn(), review: vi.fn(), find: vi.fn(), wait: vi.fn() }));
vi.mock("@/lib/server/auth", async (original) => ({ ...(await original<typeof import("@/lib/server/auth")>()), getAuthUser: auth }));
vi.mock("@/lib/gateway/clients/verification.client", () => ({ reviewArtist: review }));
vi.mock("@/lib/gateway/clients/artwork.client", () => ({ findArtist: find }));
vi.mock("@/lib/server/await-projection", () => ({ awaitProjection: wait }));
import { POST } from "./route";

const admin = { id: "11111111-1111-4111-8111-111111111111", role: "admin" };
const call = (body: unknown) => POST(new NextRequest("http://localhost/api/admin/artists/ar1/review", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "ar1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(admin);
  review.mockResolvedValue({ id: "ar1", verificationStatus: "verified" });
  wait.mockResolvedValue(true);
});

it("refuses anyone who is not an admin and validates the status and the rejection note", async () => {
  auth.mockResolvedValue({ ...admin, role: "buyer" });
  expect((await call({ status: "verified" })).status).toBe(403);
  auth.mockResolvedValue(admin);
  expect((await call({ status: "x" })).status).toBe(400);
  expect((await call({ status: "rejected" })).status).toBe(400);
  expect(review).not.toHaveBeenCalled();
});

it("waits until the artist read model shows the decision before answering", async () => {
  expect((await call({ status: "rejected", note: "Broken link" })).status).toBe(200);
  const [read, done] = wait.mock.calls[0];
  find.mockResolvedValue({ verificationStatus: "pending" });
  expect(done(await read())).toBe(false);
  find.mockResolvedValue({ verificationStatus: "rejected" });
  expect(done(await read())).toBe(true);
});

it("keeps the 409 answer when the review itself fails", async () => {
  review.mockRejectedValue(new Error("down"));
  expect((await call({ status: "verified" })).status).toBe(409);
});
