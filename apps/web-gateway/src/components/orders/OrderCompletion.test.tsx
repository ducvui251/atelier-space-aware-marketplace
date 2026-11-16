import { expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.stubGlobal("React", React);
vi.mock("@/lib/client/api", () => ({ apiFetch: vi.fn(), requestError: vi.fn() }));
import { OrderCompletion, OrderCompletionActions, OrderCompletionLines } from "./OrderCompletion";

const NOW = Date.parse("2026-11-11T12:00:00Z");
const base = { id: "o1", buyerId: "b1", artworkId: "a1", editionType: "original", totalAmount: 10, currency: "USD", createdAt: "2026-11-09T00:00:00Z", shippingAddress: { fullName: "B", address: "1", city: "H", phone: "0" }, shipment: null } as const;
const html = (order: object, reportOpen = false) => renderToStaticMarkup(<OrderCompletion order={{ ...base, ...order } as never} reportOpen={reportOpen} onChanged={() => {}} now={NOW} />);

it("a shipped order offers Mark as received and Request return, and says when it completes by itself", () => {
  const out = html({ status: "shipped", autoCompletesAt: "2026-11-12T12:00:00Z" });
  expect(out).toContain("Mark as received");
  expect(out).toContain("Request return");
  expect(out).toContain("Completes automatically on Nov 12");
  expect(out).not.toContain("Submit return request"); // the reason box opens on demand
});

it("a completed order inside the 7 days offers only Request return", () => {
  const out = html({ status: "completed", completedAt: "2026-11-09T12:00:00Z" });
  expect(out).toContain("Request return");
  expect(out).not.toContain("Mark as received");
  expect(out).not.toContain("Completes automatically");
});

it("a completed order past the 7 days offers nothing", () => {
  expect(html({ status: "completed", completedAt: "2026-10-01T00:00:00Z" })).not.toContain("Request return");
});

it("a return request shows where it stands, and hides the button", () => {
  for (const [returnStatus, text] of [["requested", "Return requested"], ["approved", "Return approved. The refund is on its way."], ["rejected", "Return declined"]] as const) {
    const out = html({ status: "shipped", autoCompletesAt: "2026-11-12T12:00:00Z", returnStatus });
    expect(out).toContain(text);
    expect(out).not.toContain(">Request return<");
    if (returnStatus !== "rejected") expect(out).not.toContain("Completes automatically"); // the sweep leaves it alone while a return is open or approved
    else expect(out).toContain("Completes automatically");
  }
});

it("an order that has not shipped shows none of it", () => {
  const out = html({ status: "paid" });
  for (const text of ["Mark as received", "Request return", "Completes automatically"]) expect(out).not.toContain(text);
});

it("a refunded order offers none of the post-shipping actions", () => {
  const out = html({ status: "shipped", autoCompletesAt: "2026-11-12T12:00:00Z", paymentStatus: "refunded" });
  for (const text of ["Mark as received", "Request return", "Completes automatically"]) expect(out).not.toContain(text);
});

it("shows the page's other actions (Report a problem, Continue checkout) in the same row as its own, even when it has none of its own", () => {
  const withChild = (order: object) => renderToStaticMarkup(<OrderCompletion order={{ ...base, ...order } as never} reportOpen={false} onChanged={() => {}} now={NOW}><button>Report a problem</button></OrderCompletion>);
  const shipped = withChild({ status: "shipped", autoCompletesAt: "2026-11-12T12:00:00Z" });
  expect(shipped).toMatch(/Mark as received[\s\S]*Request return[\s\S]*Report a problem/); // one row, in this order
  expect(shipped.match(/<button[^>]*>Report a problem/g)).toHaveLength(1);
  const old = withChild({ status: "completed", completedAt: "2026-10-01T00:00:00Z" });
  expect(old).toContain("Report a problem");
  expect(old).not.toContain("Request return");
});

it("the actions alone are just the buttons (so a form can put them in its own row), and the lines alone are just the notes", () => {
  const order = { ...base, status: "shipped", autoCompletesAt: "2026-11-12T12:00:00Z", returnStatus: undefined } as never;
  const actions = renderToStaticMarkup(<OrderCompletionActions order={order} reportOpen={false} onChanged={() => {}} now={NOW}><button>Report a problem</button></OrderCompletionActions>);
  expect(actions).toMatch(/Mark as received<\/button><button[^>]*>Request return<\/button><button>Report a problem<\/button>/);
  expect(actions).not.toContain("Completes automatically");
  const lines = renderToStaticMarkup(<OrderCompletionLines order={order} now={NOW} />);
  expect(lines).toContain("Completes automatically on Nov 12");
  expect(lines).not.toContain("<button");
  expect(renderToStaticMarkup(<OrderCompletionLines order={{ ...base, status: "completed", returnStatus: "requested" } as never} now={NOW} />)).toContain("Return requested");
});
