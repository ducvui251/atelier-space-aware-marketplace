import type { NextRequest } from "next/server";
import { ChangePasswordRequestSchema, parseBody } from "@atelier/contracts";
import { createClient, createVerifier } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/server/auth";
import { json, errorResponse } from "@/lib/server/respond";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";

/** Signed-in password change. The password lives only in Supabase Auth; this checks the old one, sets the new one and signs the other devices out. */
export async function POST(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return errorResponse("Unauthorized", 401);

  // Every try checks the old password, so someone holding a stolen session could guess it: cap tries per visitor and per account.
  if (!rateLimit(clientKey(request, "password"), 5, 60_000).ok || !rateLimit(`password-user:${user.id}`, 5, 60_000).ok) {
    return errorResponse("Too many attempts. Try again later.", 429);
  }

  const parsed = parseBody(ChangePasswordRequestSchema, await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.message, 400);
  const { currentPassword, newPassword } = parsed.data;

  try {
    const { error: wrong } = await createVerifier().auth.signInWithPassword({ email: user.email, password: currentPassword });
    if (wrong) {
      if (!wrong.status || wrong.status >= 500) throw wrong;
      return wrong.status === 429 ? errorResponse("Too many attempts. Try again later.", 429) : errorResponse("Current password is incorrect", 400);
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      if (error.status === 401) return errorResponse("Your session has expired. Sign in again.", 401);
      if (!error.status || error.status >= 500) throw error;
      return errorResponse(error.message, 400); // e.g. Supabase's own password policy
    }

    try {
      await supabase.auth.signOut({ scope: "others" });
    } catch {} // the password is already changed; the other devices keep working until their tokens expire
    return json({ success: true });
  } catch {
    return errorResponse("Authentication service unavailable", 503);
  }
}
