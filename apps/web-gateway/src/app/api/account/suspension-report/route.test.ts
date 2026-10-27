import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, request } = vi.hoisted(() => ({ auth: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuthUser: auth }));
vi.mock("@/lib/gateway/http-client", async (original) => ({ ...(await original<typeof import("@/lib/gateway/http-client")>()), requestService: request }));
vi.mock("@atelier/config/principal", () => ({ signPrincipal: () => "signed" }));
import { ServiceClientError } from "@/lib/gateway/http-client";
import { GET, POST } from "./route";

const suspendedArtist = { id: "11111111-1111-4111-8111-111111111111", role: "artist", suspension: { reason: "spam" } };
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/account/suspension-report", { method: "POST", body: JSON.stringify(body) }));
const get = () => GET(new NextRequest("http://localhost/api/account/suspension-report"));

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue(suspendedArtist);
  request.mockResolvedValue({ report: { id: "r1", message: "hi", createdAt: "2026-10-26T00:00:00Z" } });
});

it("lets a suspended artist through (the auth lookup opts in to suspended accounts)", async () => {
  await post({ message: "hello" });
  expect(auth.mock.calls[0][1]).toEqual({ allowSuspended: true });
});

it("refuses anonymous callers with 401 and stores nothing", async () => {
  auth.mockResolvedValue(null);
  expect((await post({ message: "hello" })).status).toBe(401);
  expect(request).not.toHaveBeenCalled();
});

it("refuses an artist who is not suspended, and customers, with 403 without calling the service", async () => {
  for (const user of [{ ...suspendedArtist, suspension: undefined }, { ...suspendedArtist, role: "buyer" }, { ...suspendedArtist, role: "admin" }]) {
    auth.mockResolvedValue(user);
    expect((await post({ message: "hello" })).status).toBe(403);
    expect((await get()).status).toBe(403);
  }
  expect(request).not.toHaveBeenCalled();
});

it("rejects a blank or over-long message with 400 before calling the service", async () => {
  expect((await post({ message: "   " })).status).toBe(400);
  expect((await post({ message: "x".repeat(1001) })).status).toBe(400);
  expect((await post({})).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
});

it("forwards the trimmed message with the signed principal and answers 201", async () => {
  const response = await post({ message: "  please look again  " });
  expect(response.status).toBe(201);
  expect(request.mock.calls[0][1]).toBe("/v1/account/me/suspension-report");
  expect(request.mock.calls[0][2]).toMatchObject({ method: "POST", body: { message: "please look again" }, headers: { "x-principal": "signed" } });
});

it("passes the 24-hour wait on with the time the artist can write again", async () => {
  request.mockRejectedValue(new ServiceClientError("You can file one report every 24 hours", "account", 429, "c1", { nextReportAt: "2026-10-27T10:00:00.000Z" }));
  const response = await post({ message: "again" });
  expect(response.status).toBe(429);
  expect(await response.json()).toMatchObject({ nextReportAt: "2026-10-27T10:00:00.000Z" });
});

it("turns an upstream outage into a clear 502", async () => {
  request.mockRejectedValue(new Error("fetch failed"));
  const response = await post({ message: "hello" });
  expect(response.status).toBe(502);
  expect((await response.json()).error).toBe("Couldn't send your report right now. Please try again.");
});

it("GET returns whether a report can be filed now", async () => {
  request.mockResolvedValue({ eligible: false, nextReportAt: "2026-10-27T10:00:00.000Z" });
  expect(await (await get()).json()).toEqual({ eligible: false, nextReportAt: "2026-10-27T10:00:00.000Z" });
});
