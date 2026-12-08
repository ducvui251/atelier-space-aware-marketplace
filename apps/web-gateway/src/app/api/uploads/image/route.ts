import { createHash } from "node:crypto";
import { createClient as createStorageClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { IMAGE_UPLOAD_ALLOWED_MIME_TYPES, IMAGE_UPLOAD_MAX_BYTES, ImageUploadResponseSchema } from "@atelier/contracts";
import { getAuthUser, requireRole } from "@/lib/server/auth";
import { createClient } from "@/lib/supabase/server";
import { colorsOfImage } from "@/lib/artwork-colors";
import { classifyArt, detectAi, scanProvenance } from "@/lib/ai-provenance";
import { phashOfImage } from "@/lib/phash";
import { signDetection } from "@/lib/server/ai-detection-token";
import { json, errorResponse } from "@/lib/server/respond";

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
const STORAGE_BUCKET = "artwork-images";
const STORAGE_TIMEOUT_MS = 10_000;

/** Bound Storage network work while keeping the caller's Supabase abort signal. */
async function fetchWithUploadTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const upstreamSignal = init?.signal;
  const abortForCaller = () => controller.abort();
  if (upstreamSignal?.aborted) abortForCaller();
  else upstreamSignal?.addEventListener("abort", abortForCaller, { once: true });
  const timer = setTimeout(() => controller.abort(), STORAGE_TIMEOUT_MS);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    // Read a clone before clearing the timer so the Storage response body is
    // covered by the same deadline as the upload request.
    await response.clone().arrayBuffer();
    return response;
  } finally {
    clearTimeout(timer);
    upstreamSignal?.removeEventListener("abort", abortForCaller);
  }
}

/**
 * The browser uploads only to this Gateway route. It validates the artist's
 * Supabase session and account role, then uses the cookie-bound Storage
 * client or a server-only storage credential. The authenticated user's ID
 * determines the `artist-<uid>/` folder. The public bucket serves images.
 */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  const roleError = requireRole(user, ["artist"]);
  if (roleError) return errorResponse(roleError, user ? 403 : 401);

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return errorResponse("A 'file' field is required", 400);
  if (!IMAGE_UPLOAD_ALLOWED_MIME_TYPES.includes(file.type as (typeof IMAGE_UPLOAD_ALLOWED_MIME_TYPES)[number])) {
    return errorResponse(`Unsupported image type '${file.type}'. Allowed: ${IMAGE_UPLOAD_ALLOWED_MIME_TYPES.join(", ")}`, 400);
  }
  if (file.size === 0 || file.size > IMAGE_UPLOAD_MAX_BYTES) {
    return errorResponse(`Image must be between 1 and ${IMAGE_UPLOAD_MAX_BYTES} bytes`, 400);
  }

  let supabase;
  try {
    supabase = await createClient(fetchWithUploadTimeout);
  } catch {
    return errorResponse("Image upload is not configured on this deployment", 500);
  }

  let authUserId: string;
  try {
    const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
    if (authError || !authUser) return errorResponse("A signed-in Supabase session is required", 401);
    authUserId = authUser.id;
  } catch (error) {
    const message = error instanceof Error ? `${error.name} ${error.message}` : "";
    return /abort|timeout/i.test(message)
      ? errorResponse("Supabase session validation timed out", 504)
      : errorResponse("Supabase session validation is unavailable", 503);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = EXTENSION_BY_MIME[file.type] ?? "bin";
  // A content-addressed path makes retrying after a lost Gateway response
  // safe: the existing object has the same bytes and can be returned again.
  const digest = createHash("sha256").update(bytes).digest("hex");
  const path = `artist-${authUserId}/${digest}.${extension}`;

  // Some deployments use a server-only storage credential instead of Storage
  // RLS. The artist role and Supabase session are checked before this point,
  // and neither the bucket nor object path is supplied by the caller.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const storage = serviceKey
    ? createStorageClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: fetchWithUploadTimeout },
      }).storage
    : supabase.storage;

  let uploadError;
  try {
    ({ error: uploadError } = await storage.from(STORAGE_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false }));
  } catch (error) {
    const message = error instanceof Error ? `${error.name} ${error.message}` : "";
    return /abort|timeout/i.test(message)
      ? errorResponse("Image upload timed out; retry the upload", 504)
      : errorResponse("Failed to store the uploaded image", 502);
  }

  const duplicate = uploadError?.message.toLowerCase().includes("already exists") ?? false;
  if (uploadError && !duplicate) {
    return /abort|timeout/i.test(uploadError.message)
      ? errorResponse("Image upload timed out; retry the upload", 504)
      : errorResponse("Failed to store the uploaded image", 502);
  }

  const { data } = storage.from(STORAGE_BUCKET).getPublicUrl(path);
  // The colours come from the picture itself, so the catalog's colour filter has real data for every new artwork.
  // The AI checks run alongside: markers in the file, then the open-source detector (fails open, never blocks an upload).
  const [dominantColors, detected, phash, art] = await Promise.all([colorsOfImage(bytes), detectAi(bytes, file.type), phashOfImage(bytes), classifyArt(bytes, file.type)]);
  const scan = scanProvenance(bytes);
  const detectionToken = signDetection({ imageUrl: data.publicUrl, aiMetadataHit: scan.metadataHit, ...(detected ? { aiScore: detected.score, aiModel: detected.model } : {}), ...(phash ? { phash } : {}) });
  const validated = ImageUploadResponseSchema.safeParse({
    url: data.publicUrl,
    dominantColors,
    aiMetadataHit: scan.metadataHit,
    ...(detected ? { aiScore: detected.score } : {}),
    ...(phash ? { phash } : {}),
    ...(art?.styles.length ? { styleSuggestions: art.styles } : {}),
    ...(art?.genres.length ? { genreSuggestions: art.genres } : {}),
    ...(art?.techniques.length ? { techniqueSuggestions: art.techniques } : {}),
    ...(detectionToken ? { detectionToken } : {}),
  });
  if (!validated.success) return errorResponse("Upload succeeded but returned an invalid URL", 500);
  return json(validated.data, duplicate ? 200 : 201);
}
