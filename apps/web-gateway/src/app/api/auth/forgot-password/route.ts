import type { NextRequest } from "next/server";
import { ForgotPasswordRequestSchema, parseBody } from "@atelier/contracts";
import { createVerifier } from "@/lib/supabase/server";
import { json, errorResponse } from "@/lib/server/respond";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";

/**
 * Step 1 of "forgot password": Supabase e-mails a one-time code to the address. The answer is the same whether or not the
 * address has an account (Supabase reports success for an unknown one too), so this cannot be used to find out who is registered.
 * The e-mail only carries a code if the "Reset Password" template in the Supabase dashboard contains {{ .Token }}.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseBody(ForgotPasswordRequestSchema, body);
  if (!parsed.success) return errorResponse(parsed.message, 400);
  const { email } = parsed.data;

  // Each request sends a real e-mail: cap them per visitor and per address, so nobody can flood an inbox.
  if (!rateLimit(clientKey(request, "forgot-password"), 5, 60_000).ok || !rateLimit(`forgot-password-email:${email}`, 3, 10 * 60_000).ok) {
    return errorResponse("Too many requests. Try again in a few minutes.", 429);
  }

  try {
    const { error } = await createVerifier().auth.resetPasswordForEmail(email);
    // Supabase answers 429 ("too soon after the last e-mail") only for an address that HAS an account; an unknown one always gets
    // 200. Passing that on would let two quick requests tell who is registered, so it is answered like success. A real outage still is one.
    if (error && error.status !== 429) throw error;
    return json({ success: true });
  } catch {
    return errorResponse("We couldn't send the code right now. Please try again in a few minutes.", 503);
  }
}
