"use client";

import { cloneElement, createContext, useContext, useLayoutEffect, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";

import type { ExhibitionEditorViewport } from "./ExhibitionEditorViewport";

interface EditorLayout {
  viewport?: ReactElement<ComponentProps<typeof ExhibitionEditorViewport>>;
  canvas: ReactNode;
  workflowNavigation: ReactNode;
  previewMode?: boolean;
  fullscreen?: boolean;
  children: ReactNode;
}

const SharedLayoutContext = createContext<((layout: EditorLayout) => void) | null>(null);

function Layout({ viewport, canvas, workflowNavigation, previewMode = false, fullscreen = false, children }: EditorLayout) {
  return (
    <div className={`grid min-h-0 flex-1 ${previewMode ? "grid-rows-1 lg:grid-cols-1" : "grid-rows-2 lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_390px]"}`}>
      <main className={`${fullscreen ? "fixed inset-0 z-[110]" : "relative"} min-h-0 overflow-hidden bg-[#999ba1]`}>
        <div className="absolute inset-0">{viewport}</div>
        {canvas}
      </main>
      {!previewMode ? (
        <aside className="flex min-h-0 flex-col border-t border-border bg-background lg:border-l lg:border-t-0">
          {workflowNavigation}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </aside>
      ) : null}
    </div>
  );
}

/** Keeps the viewport at one React tree position across workflow steps. */
export function SharedEditorLayout({ children, previewMode = false, onExitPreview }: { children: ReactNode; previewMode?: boolean; onExitPreview?: () => void }) {
  const [layout, setLayout] = useState<EditorLayout | null>(null);
  return (
    <SharedLayoutContext.Provider value={setLayout}>
      {children}
      {layout ? <Layout {...layout}
        previewMode={previewMode || layout.previewMode}
        fullscreen={previewMode ? false : layout.fullscreen}
        viewport={previewMode && layout.viewport ? cloneElement(layout.viewport, {
          showCeilings: true, readOnly: true, tool: "select", selectedWallId: null,
          selectedStructure: null, wallTransformMode: undefined, onPaintWallpaper: undefined,
          guidedCameraPoint: undefined, guidedPoints: [], groundPlacementEnabled: false,
          showLightMarkers: false,
          rotationPivotPicking: false, onWallPointerDown: undefined, onWallPointerMove: undefined,
          onDeselect: undefined, onGroundPointerDown: () => false,
          onGroundPointerUp: () => undefined, onGroundPointerCancel: () => undefined,
        }) : layout.viewport}
        canvas={previewMode ? <button type="button" onClick={onExitPreview} className="absolute right-4 top-4 rounded-full bg-slate-900/80 px-4 py-2 text-sm font-medium text-white shadow-lg">Exit preview</button> : layout.canvas}
      /> : null}
    </SharedLayoutContext.Provider>
  );
}

export function ExhibitionEditorStepLayout({ viewport, canvas, workflowNavigation, previewMode = false, fullscreen = false, children }: EditorLayout) {
  const publish = useContext(SharedLayoutContext);
  useLayoutEffect(() => {
    publish?.({ viewport, canvas, workflowNavigation, previewMode, fullscreen, children });
  }, [publish, viewport, canvas, workflowNavigation, previewMode, fullscreen, children]);
  if (publish) return null;
  return <Layout viewport={viewport} canvas={canvas} workflowNavigation={workflowNavigation} previewMode={previewMode} fullscreen={fullscreen}>{children}</Layout>;
}
