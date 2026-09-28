import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireExhibitionAccess } from "@/lib/server/exhibition-access";
import { errorResponse, json } from "@/lib/server/respond";

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
};
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireExhibitionAccess(request, id);
  if (!access.ok) return access.response;

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) return errorResponse("A 'file' field is required", 400);
  const extension = AUDIO_EXTENSIONS[file.type];
  if (!extension) return errorResponse("Audio must be MP3, WAV, or OGG", 400);
  if (file.size === 0 || file.size > MAX_AUDIO_BYTES) return errorResponse("Audio must be between 1 byte and 16 MB", 400);

  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return errorResponse("Audio upload is not configured on this deployment", 500);
  }

  let userId: string;
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return errorResponse("A signed-in Supabase session is required", 401);
    userId = user.id;
  } catch {
    return errorResponse("Supabase session validation is unavailable", 503);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  const path = `artist-${userId}/exhibition-audio/${digest}.${extension}`;
  const storage = supabase.storage.from("artwork-images");
  let uploadError;
  try {
    ({ error: uploadError } = await storage.upload(path, bytes, { contentType: file.type, upsert: false }));
  } catch {
    return errorResponse("Failed to store the audio file", 502);
  }
  const duplicate = uploadError?.message.toLowerCase().includes("already exists") ?? false;
  if (uploadError && !duplicate) return errorResponse("Failed to store the audio file", 502);

  return json({ url: storage.getPublicUrl(path).data.publicUrl }, duplicate ? 200 : 201);
}
