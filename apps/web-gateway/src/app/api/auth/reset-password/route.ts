import type { NextRequest } from "next/server";
import { ResetPasswordRequestSchema, parseBody } from "@atelier/contracts";
import { createVerifier } from "@/lib/supabase/server";
import { json, errorResponse } from "@/lib/server/respond";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";

/** Step 2 of "forgot password": the e-mailed code proves the address is theirs, then the new password is set and every device is signed out. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseBody(ResetPasswordRequestSchema, body);
  if (!parsed.success) return errorResponse(parsed.message, 400);
  const { email, code, newPassword } = parsed.data;

  // A six-digit code can be guessed, so tries are capped per visitor and, tighter, per address.
  if (!rateLimit(clientKey(request, "reset-password"), 10, 60_000).ok || !rateLimit(`reset-password-email:${email}`, 5, 10 * 60_000).ok) {
    return errorResponse("Too many attempts. Try again in a few minutes.", 429);
  }

  try {
    // A session-less client: the code signs it in only in memory, long enough to set the password.
    const supabase = createVerifier();
    const { error: wrong } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
    if (wrong) {
      if (!wrong.status || wrong.status >= 500) throw wrong;
      return errorResponse("That code is incorrect or has expired", 400);
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      if (!error.status || error.status >= 500) throw error;
      // e.g. Supabase's own password policy, or the same password as before. The code is spent by now, so say so.
      return errorResponse(`${error.message.replace(/\.$/, "")}. This code has been used, so request a new one to try again.`, 400);
    }

    // A reset is the usual answer to a suspected break-in: if the sign-out of every device fails, the page must not claim it worked.
    let signedOutEverywhere = true;
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
      if (signOutError) signedOutEverywhere = false;
    } catch {
      signedOutEverywhere = false;
    }
    return json({ success: true, signedOutEverywhere });
  } catch {
    return errorResponse("Authentication service unavailable", 503);
  }
}
