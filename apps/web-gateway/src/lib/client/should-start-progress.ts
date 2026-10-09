/** True when a click will start a same-origin client navigation to a different path or query. */
export function shouldStartProgress(
  event: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    defaultPrevented: boolean;
  },
  anchor: { href: string; target: string; hasDownload: boolean } | null,
  currentUrl: string,
): boolean {
  if (!anchor || anchor.hasDownload) return false;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  // Limitation: a link that calls preventDefault in its own onClick runs AFTER this capture listener, so
  // defaultPrevented is always false here and the bar would stay until the 10 s failsafe (no such link exists today).
  if (event.defaultPrevented) return false;
  if (anchor.target !== "" && anchor.target !== "_self") return false;
  try {
    const to = new URL(anchor.href);
    const from = new URL(currentUrl);
    return to.origin === from.origin && to.pathname + to.search !== from.pathname + from.search;
  } catch {
    return false;
  }
}

/** True when a button/input/label etc. sits between the click target and the anchor (it handles the click itself). */
export function hasNestedInteractive(
  target: { closest(selector: string): unknown },
  anchor: { contains(node: never): boolean },
): boolean {
  const hit = target.closest("button, [role=button], input, select, textarea, label, summary");
  return !!hit && hit !== anchor && anchor.contains(hit as never);
}
