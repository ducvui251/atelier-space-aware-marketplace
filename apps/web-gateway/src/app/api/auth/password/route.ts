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
    const verifier = createVerifier();
    const { error: wrong } = await verifier.auth.signInWithPassword({ email: user.email, password: currentPassword });
    if (wrong) {
      if (!wrong.status || wrong.status >= 500) throw wrong;
      return wrong.status === 429 ? errorResponse("Too many attempts. Try again later.", 429) : errorResponse("Current password is incorrect", 400);
    }

    // That check just signed this client in (in memory only): a seconds-old session, which is what Supabase's "secure password
    // change" setting asks for, so the new password is set through it rather than through the visitor's cookie session, which may be
    // days old. The session is thrown away right after, "local" so it can only ever end itself, never the visitor's own.
    const { error } = await verifier.auth.updateUser({ password: newPassword });
    await verifier.auth.signOut({ scope: "local" }).catch(() => {});
    if (error) {
      if (!error.status || error.status >= 500) throw error;
      return errorResponse(error.message, 400); // e.g. Supabase's own password policy
    }

    try {
      await (await createClient()).auth.signOut({ scope: "others" }); // keeps this device signed in
    } catch {} // the password is already changed; the other devices keep working until their tokens expire
    return json({ success: true });
  } catch {
    return errorResponse("Authentication service unavailable", 503);
  }
}
