import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * What the upload route learned about an image, signed so the artwork form can carry it to
 * the create/update call without being able to change it. The browser sees the token but cannot
 * forge a lower score or drop a marker; the server re-checks it against the image URL it is saved with.
 * Same secret as the caller principal (ATELIER_PRINCIPAL_SIGNING_SECRET), held only by the gateway and the services that verify identity.
 */
export interface AiDetectionClaim {
  imageUrl: string;
  aiMetadataHit: boolean;
  aiScore?: number;
  aiModel?: string;
  /** Perceptual hash of the picture (signed 64-bit decimal string). */
  phash?: string;
}

const TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // an artist can take a while to fill in the form

function secret(): string | null {
  return process.env.ATELIER_PRINCIPAL_SIGNING_SECRET || null;
}

export function signDetection(claim: AiDetectionClaim, now = Date.now()): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ ...claim, exp: now + TOKEN_TTL_MS })).toString("base64url");
  return `${payload}.${createHmac("sha256", key).update(payload).digest("hex")}`;
}

/** The claim when the token is genuine and unexpired, else null. */
export function verifyDetection(token: unknown, now = Date.now()): AiDetectionClaim | null {
  const key = secret();
  if (!key || typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const expected = Buffer.from(createHmac("sha256", key).update(payload).digest("hex"), "hex");
  const actual = Buffer.from(signature, "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AiDetectionClaim & { exp?: number };
    if (typeof parsed.exp !== "number" || now > parsed.exp || typeof parsed.imageUrl !== "string" || typeof parsed.aiMetadataHit !== "boolean") return null;
    return {
      imageUrl: parsed.imageUrl,
      aiMetadataHit: parsed.aiMetadataHit,
      ...(typeof parsed.aiScore === "number" ? { aiScore: parsed.aiScore } : {}),
      ...(typeof parsed.aiModel === "string" ? { aiModel: parsed.aiModel } : {}),
      ...(typeof parsed.phash === "string" && /^-?\d{1,19}$/.test(parsed.phash) ? { phash: parsed.phash } : {}),
    };
  } catch {
    return null;
  }
}
