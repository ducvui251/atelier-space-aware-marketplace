"use client";

import * as React from "react";
import { CountrySelect } from "@/components/ui/country-select";
import { FilterSelect } from "@/components/ui/filter-select";
import { Input } from "@/components/ui/input";
import { useApiResource } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

type States = { country: string; states: { code: string; value: string; name: string }[] };
type Cities = { country: string; state: string; cities: string[] };
const OTHER = "__other__";

export interface RegionValues { country: string; state: string; city: string }

interface RegionFieldsProps extends RegionValues {
  errors: Partial<Record<keyof RegionValues, string>>;
  onChange: (key: keyof RegionValues, value: string) => void;
  /** Height and the like, for both the lists and the text boxes. */
  className?: string;
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-caption font-medium text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="text-caption text-destructive-foreground">{error}</span> : null}
    </label>
  );
}

/**
 * Country, then its state or province, then that state's city, each list following the one above. Wherever the data has
 * no list (or the city is not in it) the box takes typing instead, so nobody gets stuck.
 */
export function RegionFields({ country, state, city, errors, onChange, className }: RegionFieldsProps) {
  const [typing, setTyping] = React.useState(false);
  const stateData = useApiResource<States>(country ? `/api/geo?country=${country}` : null);
  // answers for the previous country must not show while the next one loads
  const states = stateData.data?.country === country ? stateData.data.states : [];
  const code = states.find((entry) => entry.value === state || entry.name === state)?.code;
  const cityData = useApiResource<Cities>(code ? `/api/geo?country=${country}&state=${encodeURIComponent(code)}` : null);
  const cities = cityData.data?.country === country && cityData.data.state === code ? cityData.data.cities : [];
  const list = cn("w-full", className);

  // A saved value the data spells differently stays selectable, so editing an old address does not silently lose it.
  const stateOptions = [{ value: "", label: "Select…" }, ...states.map((entry) => ({ value: entry.value, label: entry.name }))];
  if (state && !states.some((entry) => entry.value === state)) stateOptions.push({ value: state, label: state });
  const cityOptions = [{ value: "", label: "Select…" }, ...cities.map((name) => ({ value: name, label: name })), { value: OTHER, label: "Other (type it)" }];
  if (city && !cities.includes(city)) cityOptions.splice(1, 0, { value: city, label: city });

  const needsState = states.length > 0 && !code;
  return (
    <>
      <Field label="Country" error={errors.country}>
        <CountrySelect
          value={country}
          className={cn(list, errors.country && "border-destructive")}
          onChange={(next) => { setTyping(false); onChange("country", next); onChange("state", ""); onChange("city", ""); }}
        />
      </Field>
      <Field label="State / province" error={errors.state}>
        {states.length ? (
          <FilterSelect ariaLabel="State / province" value={state} options={stateOptions} className={list} onChange={(next) => { setTyping(false); onChange("state", next); onChange("city", ""); }} />
        ) : (
          <Input aria-label="State / province" value={state} placeholder="If applicable" className={className} onChange={(event) => onChange("state", event.target.value)} />
        )}
      </Field>
      <Field label="City" error={errors.city}>
        {!typing && (needsState || cities.length) ? (
          <FilterSelect
            ariaLabel="City"
            value={city}
            disabled={needsState && !city}
            options={needsState && !city ? [{ value: "", label: "Select a state first" }] : cityOptions}
            className={cn(list, errors.city && "border-destructive")}
            onChange={(next) => { if (next === OTHER) { setTyping(true); onChange("city", ""); } else onChange("city", next); }}
          />
        ) : (
          <Input aria-label="City" value={city} aria-invalid={Boolean(errors.city)} className={cn(className, errors.city && "border-destructive")} onChange={(event) => onChange("city", event.target.value)} />
        )}
      </Field>
    </>
  );
}
