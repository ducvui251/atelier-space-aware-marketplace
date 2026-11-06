import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PortalContainerProvider, usePortalContainer } from "./portal-container";

beforeEach(() => vi.stubGlobal("React", React));

function Probe() {
  const container = usePortalContainer();
  return <span>{container ? `container:${container.id}` : "default"}</span>;
}

it("is the default (document.body) without a provider, so admin and customer pages are unchanged", () => {
  expect(renderToStaticMarkup(<Probe />)).toContain("default");
});

it("hands the workspace element to the popups inside it, and the default until that element exists", () => {
  const el = { id: "work-root" } as unknown as HTMLElement;
  expect(renderToStaticMarkup(<PortalContainerProvider container={el}><Probe /></PortalContainerProvider>)).toContain("container:work-root");
  expect(renderToStaticMarkup(<PortalContainerProvider container={null}><Probe /></PortalContainerProvider>)).toContain("default");
});
