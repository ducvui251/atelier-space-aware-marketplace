type ComplaintLike = { id: string; orderId?: string | null; status: "open" | "resolved" | "rejected"; resolutionNote?: string | null; kind?: string | null };

/** The status of the latest report per order (a return request is not a report: it has its own line). Items arrive newest first, so the first one seen wins. */
export function complaintByOrder(items: ComplaintLike[]): Map<string, { status: string; note?: string }> {
  const byOrder = new Map<string, { status: string; note?: string }>();
  for (const c of items) {
    if (c.kind !== "return" && c.orderId && !byOrder.has(c.orderId)) byOrder.set(c.orderId, { status: c.status, note: c.resolutionNote ?? undefined });
  }
  return byOrder;
}
