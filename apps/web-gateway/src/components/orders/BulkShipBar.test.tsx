import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BulkShipBarView, type BulkShipState } from "./BulkShipBar";

beforeEach(() => vi.stubGlobal("React", React));

const idle: BulkShipState = { confirming: null, progress: null, result: null };
const noop = () => {};
const view = (props: { selected?: number; total?: number; allOnPageSelected?: boolean; state?: Partial<BulkShipState> } = {}) =>
  renderToStaticMarkup(
    <BulkShipBarView selected={props.selected ?? 0} total={props.total ?? 8} allOnPageSelected={props.allOnPageSelected ?? false} state={{ ...idle, ...props.state }} onTogglePage={noop} onAsk={noop} onCancel={noop} onConfirm={noop} />,
  );
const disabled = (html: string, label: string) => new RegExp(`<button[^>]*\\sdisabled=""[^>]*>${label}`).test(html);

describe("BulkShipBarView", () => {
  it("offers to mark the selected orders, and all of them, with their counts", () => {
    const html = view({ selected: 3, total: 8 });
    expect(html).toContain("3 selected");
    expect(html).toContain("Mark selected as shipped (3)");
    expect(html).toContain("Mark all as shipped (8)");
  });

  it("cannot ship an empty selection but can still ship them all", () => {
    const html = view({ selected: 0, total: 5 });
    expect(disabled(html, "Mark selected as shipped")).toBe(true);
    expect(disabled(html, "Mark all as shipped")).toBe(false);
  });

  it("has a select-all-on-this-page box that reflects whether the page is fully selected", () => {
    expect(view({ allOnPageSelected: true })).toMatch(/type="checkbox"[^>]*checked=""|checked=""[^>]*type="checkbox"/);
    expect(view({ allOnPageSelected: false })).not.toMatch(/checked=""/);
  });

  it("asks before shipping, naming how many orders and what happens to them", () => {
    const html = view({ selected: 2, total: 8, state: { confirming: "selected" } });
    expect(html).toContain("Mark 2 orders as shipped?");
    expect(html).toContain("Each order gets a tracking id and moves to Shipped.");
    expect(html).not.toContain("completed");
    expect(html).toContain(">Yes, mark as shipped<");
    expect(view({ selected: 2, total: 8, state: { confirming: "all" } })).toContain("Mark all 8 orders as shipped?");
    expect(view({ selected: 1, total: 1, state: { confirming: "selected" } })).toContain("Mark 1 order as shipped?");
  });

  it("shows progress while shipping and blocks the buttons", () => {
    const html = view({ selected: 3, state: { progress: { done: 2, total: 3 } } });
    expect(html).toContain("Shipping 2 of 3…");
    expect(disabled(html, "Mark all as shipped")).toBe(true);
  });

  it("reports the outcome, including which orders failed and why", () => {
    const ok = view({ state: { result: { shipped: 4, failed: [] } } });
    expect(ok).toContain("4 orders shipped");
    const mixed = view({ state: { result: { shipped: 2, failed: [{ id: "abcdef123456", message: "This order does not belong to the artist" }] } } });
    expect(mixed).toContain("2 shipped");
    expect(mixed).toContain("1 failed");
    expect(mixed).toContain("#ABCDEF");
    expect(mixed).toContain("This order does not belong to the artist");
  });
});
