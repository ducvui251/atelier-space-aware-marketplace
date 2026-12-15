import { getCitiesOfState, getStatesOfCountry } from "@countrystatecity/countries";
import { COUNTRY_CODES } from "@atelier/contracts";

/** `code` picks the city list; `value` is what the address keeps. */
export type Region = { code: string; value: string; name: string };

// Carriers (Shippo) want the postal abbreviation for these; elsewhere the data's codes mean nothing to a reader.
const ABBREVIATED = new Set(["US", "CA", "AU"]);

/** A country's states or provinces, A to Z. Empty when the data has none: the form then takes typing. */
export async function statesOf(country: string): Promise<Region[]> {
  if (!COUNTRY_CODES.includes(country)) return [];
  const states = await getStatesOfCountry(country);
  return states
    .map((state) => ({ code: state.iso2, value: ABBREVIATED.has(country) ? state.iso2 : state.name, name: state.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The cities of one state. The code is checked against the country's own list first: it ends up in a file path. */
export async function citiesOf(country: string, stateCode: string): Promise<string[]> {
  if (!(await statesOf(country)).some((state) => state.code === stateCode)) return [];
  const cities = await getCitiesOfState(country, stateCode);
  return [...new Set(cities.map((city) => city.name))].sort((a, b) => a.localeCompare(b));
}
