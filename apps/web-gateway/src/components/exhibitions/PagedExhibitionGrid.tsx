"use client";

import * as React from "react";
import { Pagination } from "@/components/ui/pagination";
import { MANAGE_PAGE_SIZE, pageOf } from "@/lib/manage-exhibitions";

/**
 * One section's grid of server-rendered cards, 12 to a page with its own page control, so a section with many
 * exhibitions never pushes the next section out of reach. The page state is per section.
 */
export function PagedExhibitionGrid({ cards, label }: { cards: React.ReactNode[]; label: string }) {
  const [page, setPage] = React.useState(1);
  const shown = pageOf(cards, page);

  return (
    <div className="grid gap-6">
      <div data-reveal-stagger="" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shown.items}
      </div>
      {cards.length > MANAGE_PAGE_SIZE && (
        <Pagination currentPage={shown.page} totalPages={shown.totalPages} onPageChange={setPage} label={label} />
      )}
    </div>
  );
}
