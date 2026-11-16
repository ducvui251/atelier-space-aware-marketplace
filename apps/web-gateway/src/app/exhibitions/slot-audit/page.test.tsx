import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }) }));
vi.mock("@/components/spatial/slot-audit/SlotAuditScene", () => ({ SlotAuditScene: () => null }));

import { notFound } from "next/navigation";
import SlotAuditPage from "./page";

const render = (gallery?: string) => SlotAuditPage({ searchParams: Promise.resolve(gallery === undefined ? {} : { gallery }) });

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.mocked(notFound).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("renders the audit scene for a premade gallery outside production", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const page = await render("the-picture-gallery");
  expect(notFound).not.toHaveBeenCalled();
  expect(page.props.galleryId).toBe("the-picture-gallery");
});

it("is not found in production, even for a real gallery", async () => {
  vi.stubEnv("NODE_ENV", "production");
  await expect(render("the-picture-gallery")).rejects.toThrow("NOT_FOUND");
  expect(notFound).toHaveBeenCalled();
});

it("is not found for an unknown or missing gallery id", async () => {
  vi.stubEnv("NODE_ENV", "development");
  await expect(render("nope")).rejects.toThrow("NOT_FOUND");
  await expect(render()).rejects.toThrow("NOT_FOUND");
  expect(notFound).toHaveBeenCalledTimes(2);
});
