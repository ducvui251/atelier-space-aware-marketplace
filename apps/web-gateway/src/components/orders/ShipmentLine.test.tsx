import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShipmentLine } from "./ShipmentLine";

beforeEach(() => vi.stubGlobal("React", React));

describe("ShipmentLine", () => {
  it("says the order is being prepared while an order waits to ship (no tracking id yet)", () => {
    const html = renderToStaticMarkup(<ShipmentLine status="paid" shipment={null} />);
    expect(html).toContain("Preparing");
    expect(html).not.toContain("View tracking status");
  });

  it("shows the carrier and the tracking id as plain text once shipped, with no tracking panel button", () => {
    const html = renderToStaticMarkup(<ShipmentLine status="completed" shipment={{ carrier: "shippo", trackingNumber: "SHIPPO_TRANSIT" } as never} />);
    expect(html).toContain("shippo");
    expect(html).toContain("SHIPPO_TRANSIT");
    expect(html).not.toContain("View tracking status");
    expect(html).not.toContain("Mark as received");
  });

  it("shows nothing for an order that is not paid yet or was cancelled", () => {
    expect(renderToStaticMarkup(<ShipmentLine status="pending" shipment={null} />)).toBe("");
    expect(renderToStaticMarkup(<ShipmentLine status="cancelled" shipment={null} />)).toBe("");
  });
});
