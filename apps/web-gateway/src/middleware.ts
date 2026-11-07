import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Permissive CORS for the mock REST API only, so the OpenAPI spec in
 * `api-docs/openapi.json` can be tested from an external tool (e.g.
 * editor.swagger.io, Postman) against this local dev server without the
 * browser blocking the cross-origin request.
 */
function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

export async function middleware(request: NextRequest) {
  if (request.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers: corsHeaders() });
  }

  let response = NextResponse.next({ request });
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          // Forward refreshed cookies to this route as well as the next browser request.
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    // Refreshes an expired session (the cookies are forwarded above). getClaims checks the token's signature locally
    // against Supabase's cached public keys, so this costs no network call; getUser asked the hosted server on every
    // request, and the route's own getAuthUser does that again where it needs the server's word (see auth.ts).
    await supabase.auth.getClaims();
  }
  for (const [key, value] of Object.entries(corsHeaders())) {
    response.headers.set(key, value);
  }
  return response;
}

export const config = {
  // All of /api except the admin music upload: middleware keeps only the first 10 MB of a request body, and that route takes up to 120 MB
  // (it checks the admin session itself). Raising the limit for every /api request would let anyone make the gateway buffer that much.
  matcher: "/api/((?!admin/music$).*)",
};
