import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SuspendedView, type ReportState } from "./SuspendedNotice";

beforeEach(() => vi.stubGlobal("React", React));

const idle: ReportState = { open: false, message: "", busy: false, error: null, sent: false, nextReportAt: null };
const handlers = { onOpen: () => {}, onCancel: () => {}, onMessage: () => {}, onSend: () => {}, onSignOut: () => {}, onRecheck: () => {}, rechecking: false };
const view = (props: Partial<React.ComponentProps<typeof SuspendedView>> = {}) =>
  renderToStaticMarkup(<SuspendedView reason="Counterfeit listing" canReport report={idle} {...handlers} {...props} />);

describe("SuspendedView", () => {
  it("shows the lock icon, the heading and the admin's reason", () => {
    const html = view();
    expect(html).toContain("lucide-lock");
    expect(html).toContain(">Your account has been suspended<");
    expect(html).toContain("Counterfeit listing");
  });

  it("puts File a report right next to Sign out for an artist", () => {
    const html = view();
    expect(html).toContain("File a report");
    expect(html.indexOf("File a report")).toBeLessThan(html.indexOf("Sign out"));
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>\s*File a report/);
  });

  it("gives a customer no report button", () => {
    const html = view({ canReport: false });
    expect(html).not.toContain("File a report");
    expect(html).toContain("Sign out");
  });

  it("opens a message box with a 1000 character limit and a counter", () => {
    const html = view({ report: { ...idle, open: true, message: "hello" } });
    expect(html).toMatch(/<textarea[^>]*maxLength="1000"/);
    expect(html).toContain("5/1000");
    expect(html).toContain(">Send report<");
  });

  it("cannot send an empty message", () => {
    expect(view({ report: { ...idle, open: true, message: "   " } })).toMatch(/<button[^>]*\sdisabled=""[^>]*>Send report/);
  });

  it("disables the button and says when another report is possible during the 24 h wait", () => {
    const html = view({ report: { ...idle, nextReportAt: new Date(Date.now() + 3600_000).toISOString() } });
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>File a report/);
    expect(html).toContain("You can file another report after");
  });

  it("confirms a sent report and shows an error when sending failed", () => {
    expect(view({ report: { ...idle, sent: true, nextReportAt: new Date(Date.now() + 3600_000).toISOString() } })).toContain("Report sent");
    expect(view({ report: { ...idle, open: true, message: "x", error: "Couldn't send your report right now. Please try again." } })).toContain("Couldn&#x27;t send your report right now");
  });

  it("lets the user check again whether the suspension was lifted, so no reload is needed", () => {
    expect(view()).toContain(">Check again<");
    expect(view({ rechecking: true })).toMatch(/<button[^>]*\sdisabled=""[^>]*>Checking…/);
  });
});
