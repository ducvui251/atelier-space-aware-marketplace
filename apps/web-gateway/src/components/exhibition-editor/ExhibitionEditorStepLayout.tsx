import type { ReactNode } from "react";

export function ExhibitionEditorStepLayout({
  canvas,
  workflowNavigation,
  previewMode = false,
  children,
}: {
  canvas: ReactNode;
  workflowNavigation: ReactNode;
  previewMode?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`grid min-h-0 flex-1 ${previewMode ? "grid-rows-1 lg:grid-cols-1" : "grid-rows-2 lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_390px]"}`}>
      <main className="relative min-h-0 overflow-hidden bg-[#999ba1]">{canvas}</main>
      {!previewMode ? (
        <aside className="flex min-h-0 flex-col border-t border-slate-300 bg-[#f1f2f4] lg:border-l lg:border-t-0">
          {workflowNavigation}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </aside>
      ) : null}
    </div>
  );
}
