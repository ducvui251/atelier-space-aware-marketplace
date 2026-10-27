import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewActionsView, reviewErrorMessage, type ReviewActionsState } from "./ReviewActions";

beforeEach(() => vi.stubGlobal("React", React));

const idle: ReviewActionsState = { rejecting: false, reason: "", busy: null, error: null };
const view = (state: Partial<ReviewActionsState> = {}, props: Partial<React.ComponentProps<typeof ReviewActionsView>> = {}) =>
  renderToStaticMarkup(<ReviewActionsView state={{ ...idle, ...state }} onApprove={() => {}} onStartReject={() => {}} onCancelReject={() => {}} onReason={() => {}} onConfirmReject={() => {}} {...props} />);
const disabled = (html: string, label: string) => new RegExp(`<button[^>]*\\sdisabled=""[^>]*>${label}`).test(html);

describe("ReviewActionsView", () => {
  it("shows Approve and Reject, both enabled, when idle", () => {
    const html = view();
    expect(html).toContain(">Approve<");
    expect(html).toContain(">Reject<");
    expect(disabled(html, "Approve")).toBe(false);
    expect(disabled(html, "Reject")).toBe(false);
  });

  it("gives feedback and blocks a second click while an approval is running", () => {
    const html = view({ busy: "approve" });
    expect(html).toContain("Approving…");
    expect(disabled(html, "Approving…")).toBe(true);
    expect(disabled(html, "Reject")).toBe(true);
  });

  it("asks for a reason before rejecting and blocks the empty reason and the second click", () => {
    expect(view({ rejecting: true })).toContain('placeholder="Rejection reason"');
    expect(disabled(view({ rejecting: true }), "Confirm reject")).toBe(true);
    expect(disabled(view({ rejecting: true, reason: "blurry" }), "Confirm reject")).toBe(false);
    const sending = view({ rejecting: true, reason: "blurry", busy: "reject" });
    expect(sending).toContain("Rejecting…");
    expect(disabled(sending, "Rejecting…")).toBe(true);
  });

  it("shows a failed review instead of swallowing it", () => {
    expect(view({ error: "Artwork verification failed" })).toContain("Artwork verification failed");
  });

  it("puts extra buttons (e.g. View in detail) before the review buttons", () => {
    const html = view({}, { leading: <a href="/x">View in detail</a> });
    expect(html.indexOf("View in detail")).toBeLessThan(html.indexOf(">Approve<"));
  });
});

describe("reviewErrorMessage", () => {
  it("uses the server's message and falls back to a generic one", () => {
    expect(reviewErrorMessage(new Error("Artwork verification failed"))).toBe("Artwork verification failed");
    expect(reviewErrorMessage("boom")).toBe("That didn't work. Try again.");
  });
});
