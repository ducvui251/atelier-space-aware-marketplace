import type { NextRequest } from "next/server";
import { citiesOf, statesOf } from "@/lib/server/geo";
import { errorResponse, json } from "@/lib/server/respond";

/** Public reference data for the address forms: ?country=VN lists its states, &state=<code> that state's cities. */
export async function GET(request: NextRequest) {
  const country = request.nextUrl.searchParams.get("country") ?? "";
  const state = request.nextUrl.searchParams.get("state");
  if (!country) return errorResponse("country is required", 400);
  return json(state ? { country, state, cities: await citiesOf(country, state) } : { country, states: await statesOf(country) });
}
