"use client";

import { COUNTRY_CODES } from "@atelier/contracts";
import { FilterSelect } from "@/components/ui/filter-select";

const regionName = new Intl.DisplayNames(["en"], { type: "region" });
/** Every country by its English name, A to Z; the value kept is the 2-letter code. Typing in the open list jumps to a name. */
const OPTIONS = [
  { value: "", label: "Select…" },
  ...COUNTRY_CODES.map((code) => ({ value: code, label: regionName.of(code) ?? code })).sort((a, b) => a.label.localeCompare(b.label, "en")),
];

/** The country list of an address form: the site's rounded dropdown (a native select's open list cannot be styled). */
export function CountrySelect({ value, onChange, className }: { value: string; onChange: (code: string) => void; className?: string }) {
  return <FilterSelect ariaLabel="Country" value={value} options={OPTIONS} onChange={onChange} className={className} />;
}
