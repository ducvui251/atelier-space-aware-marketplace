import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signDetection, verifyDetection } from "./ai-detection-token";

const claim = { imageUrl: "https://x.supabase.co/a.png", aiMetadataHit: false, aiScore: 0.42, aiModel: "m" };
const original = process.env.ATELIER_PRINCIPAL_SIGNING_SECRET;

beforeEach(() => { process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "test-secret"; });
afterEach(() => { if (original === undefined) delete process.env.ATELIER_PRINCIPAL_SIGNING_SECRET; else process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = original; });

describe("detection token", () => {
  it("round-trips a claim", () => {
    expect(verifyDetection(signDetection(claim))).toEqual(claim);
  });

  it("rejects a tampered payload or signature", () => {
    const token = signDetection(claim)!;
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claim, aiScore: 0, exp: Date.now() + 1e6 })).toString("base64url");
    expect(verifyDetection(`${forged}.${signature}`)).toBeNull();
    expect(verifyDetection(`${payload}.${"0".repeat(64)}`)).toBeNull();
    expect(verifyDetection(`${payload}.${signature}.x`)).toBeNull();
  });

  it("rejects an expired token and junk", () => {
    const token = signDetection(claim, Date.now() - 3 * 60 * 60 * 1000)!;
    expect(verifyDetection(token)).toBeNull();
    expect(verifyDetection(undefined)).toBeNull();
    expect(verifyDetection(42)).toBeNull();
    expect(verifyDetection("not-a-token")).toBeNull();
  });

  it("cannot sign or verify without a secret", () => {
    const token = signDetection(claim)!;
    delete process.env.ATELIER_PRINCIPAL_SIGNING_SECRET;
    expect(signDetection(claim)).toBeNull();
    expect(verifyDetection(token)).toBeNull();
  });

  it("does not accept a token signed with another secret", () => {
    const token = signDetection(claim)!;
    process.env.ATELIER_PRINCIPAL_SIGNING_SECRET = "different";
    expect(verifyDetection(token)).toBeNull();
  });
});
