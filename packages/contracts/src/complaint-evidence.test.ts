import { describe, expect, it } from "vitest";
import { CreateComplaintRequestSchema } from "./v1.ts";

const base = { reporterId: "11111111-1111-4111-8111-111111111111", orderId: "22222222-2222-4222-8222-222222222222", reason: "Never arrived" };

describe("complaint evidence link", () => {
  it("accepts a web address and no link at all", () => {
    expect(CreateComplaintRequestSchema.safeParse({ ...base, evidenceUrl: "https://example.org/photo.jpg" }).success).toBe(true);
    expect(CreateComplaintRequestSchema.safeParse(base).success).toBe(true);
  });

  it("refuses other schemes, because the admin popup opens it as a link", () => {
    for (const evidenceUrl of ["javascript:alert(1)", "data:text/html,x", "ftp://example.org/x", "example.org"]) {
      expect(CreateComplaintRequestSchema.safeParse({ ...base, evidenceUrl }).success, evidenceUrl).toBe(false);
    }
  });
});
