import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderActionsView, orderCapabilities, type OrderActionsState } from "./OrderActions";

beforeEach(() => vi.stubGlobal("React", React));

describe("orderCapabilities", () => {
  it("lets the admin cancel or delete only unpaid orders, and fix the address until it ships", () => {
    expect(orderCapabilities("pending")).toEqual({ cancel: true, delete: true, editAddress: true });
    expect(orderCapabilities("confirmed")).toEqual({ cancel: true, delete: true, editAddress: true });
    expect(orderCapabilities("cancelled")).toEqual({ cancel: false, delete: true, editAddress: false });
    expect(orderCapabilities("paid")).toEqual({ cancel: false, delete: false, editAddress: true });
    expect(orderCapabilities("shipped")).toEqual({ cancel: false, delete: false, editAddress: false });
    expect(orderCapabilities("completed")).toEqual({ cancel: false, delete: false, editAddress: false });
  });
});

const address = { fullName: "Buyer Name", address: "1 Main St", city: "Hue", state: "", postalCode: "10000", country: "VN", phone: "0123" };
const idle: OrderActionsState = { mode: "idle", busy: false, error: null, address };
const view = (status: Parameters<typeof orderCapabilities>[0], state: Partial<OrderActionsState> = {}) =>
  renderToStaticMarkup(<OrderActionsView caps={orderCapabilities(status)} state={{ ...idle, ...state }} onMode={() => {}} onAddress={() => {}} onCancelOrder={() => {}} onDeleteOrder={() => {}} onSaveAddress={() => {}} />);

describe("OrderActionsView", () => {
  it("shows the buttons the order allows and nothing for a shipped order", () => {
    const pending = view("pending");
    for (const label of ["Edit address", "Cancel order", "Delete order"]) expect(pending).toContain(label);
    const paid = view("paid");
    expect(paid).toContain("Edit address");
    expect(paid).not.toContain("Delete order");
    expect(paid).not.toContain("Cancel order");
    expect(view("shipped")).toContain("can no longer be changed");
  });

  it("asks before deleting or cancelling, and says it cannot be undone", () => {
    expect(view("cancelled", { mode: "confirm-delete" })).toContain("cannot be undone");
    expect(view("cancelled", { mode: "confirm-delete" })).toContain(">Delete permanently<");
    expect(view("pending", { mode: "confirm-cancel" })).toContain(">Cancel the order<");
  });

  it("blocks a second click while working and shows a refusal", () => {
    const busy = view("cancelled", { mode: "confirm-delete", busy: true });
    expect(busy).toMatch(/<button[^>]*\sdisabled=""[^>]*>Deleting…/);
    expect(view("pending", { error: "The buyer can still pay this order for another 30 minutes." })).toContain("can still pay");
  });

  it("edits the address in a form prefilled with the current one", () => {
    const html = view("paid", { mode: "edit-address" });
    expect(html).toMatch(/<input[^>]*value="Buyer Name"/);
    expect(html).toMatch(/<input[^>]*value="1 Main St"/);
    expect(html).toContain(">Save address<");
  });
});
