import type { NextRequest } from "next/server";
import type { AccountProfile, UserRole } from "@/types";
import { createClient } from "@/lib/supabase/server";
import { requestService } from "@/lib/gateway/http-client";
import { cachedVerification } from "@/lib/server/verified-user-cache";

function bearerToken(request: NextRequest | Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

/**
 * The signed-in account, re-read on every request. A suspended account counts as signed out (null), which is what
 * stops a suspended user on every route; only `/api/account/me` passes `allowSuspended` so the client can say why.
 */
export async function getAuthUser(request: NextRequest | Request, options: { allowSuspended?: boolean; throwOnServiceError?: boolean } = {}): Promise<AccountProfile | null> {
  try {
    const supabase = await createClient();
    const token = bearerToken(request);
    // The browser sends its session in cookies; read the access token from them (no network) so the verification below
    // can be shared between the several API calls one page load makes (see verified-user-cache).
    const accessToken = token ?? (await supabase.auth.getSession()).data.session?.access_token ?? null;
    const result = accessToken ? await cachedVerification(accessToken, () => supabase.auth.getUser(accessToken)) : await supabase.auth.getUser();
    if (result.error && options.throwOnServiceError && (!result.error.status || result.error.status >= 500)) throw result.error;
    if (result.error || !result.data.user?.id || !result.data.user.email) return null;
    const authUser = result.data.user;
    const profile = await requestService<{ user: AccountProfile & { suspendedAt?: string; suspensionReason?: string } }>("account", "/v1/account/users/sync", {
      method: "POST",
      body: {
        authUserId: authUser.id,
        email: authUser.email,
        fullName: (authUser.user_metadata?.full_name as string | undefined) ?? authUser.email,
        phone: authUser.phone,
      },
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    const { suspendedAt, suspensionReason, ...user } = profile.user;
    if (!suspendedAt) return user;
    return options.allowSuspended ? { ...user, suspension: { reason: suspensionReason ?? "" } } : null;
  } catch (error) {
    if (options.throwOnServiceError) throw error;
    return null;
  }
}

export function requireRole(user: AccountProfile | null, roles: UserRole[]): string | null {
  if (!user) return "Unauthorized: missing or invalid bearer token";
  if (!roles.includes(user.role)) return `Forbidden: requires role ${roles.join(" or ")}`;
  return null;
}

export function publicUser(user: AccountProfile): AccountProfile {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt,
    artistId: user.artistId,
    ...(user.suspension ? { suspension: user.suspension } : {}),
  };
}
