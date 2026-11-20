"use client";

import * as React from "react";
import { SegmentedSwitch } from "@/components/ui/segmented-switch";

export interface ExhibitionCategory {
  id: string;
  label: string;
  count: number;
  /** The server-rendered grid (or the empty message) for this category. */
  panel: React.ReactNode;
}

/**
 * Curated / Group / Open for artists as one switch with one panel at a time, instead of three stacked sections with a row of
 * pills above them that repeated the headings. Every panel is rendered (the inactive ones `hidden`), so switching is instant;
 * an old `#group-exhibitions` link still opens its panel.
 */
export function ExhibitionCategories({ categories }: { categories: ExhibitionCategory[] }) {
  const [active, setActive] = React.useState(categories[0]?.id ?? "");
  React.useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (categories.some((category) => category.id === hash)) setActive(hash);
    // only the first render reads the hash
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <SegmentedSwitch
        label="Exhibition categories"
        value={active}
        onChange={setActive}
        options={categories.map((category) => ({ value: category.id, label: category.label, badge: category.count }))}
      />
      {categories.map((category) => (
        <section key={category.id} id={category.id} aria-labelledby={`${category.id}-title`} hidden={category.id !== active} className="mt-6 scroll-mt-28">
          <h2 id={`${category.id}-title`} className="sr-only">{category.label} ({category.count})</h2>
          {category.panel}
        </section>
      ))}
    </div>
  );
}
