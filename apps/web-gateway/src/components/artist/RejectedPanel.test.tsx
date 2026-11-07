import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RejectedView, type ResubmitForm } from "./RejectedPanel";

beforeEach(() => vi.stubGlobal("React", React));

const form: ResubmitForm = { bio: "I paint landscapes", portfolioUrl: "https://example.org/me", message: "" };
const view = (props: Partial<React.ComponentProps<typeof RejectedView>> = {}) =>
  renderToStaticMarkup(<RejectedView reason="Portfolio link is broken" form={form} busy={false} error={null} onChange={() => {}} onSend={() => {}} {...props} />);

describe("RejectedView", () => {
  it("shows the admin's reason", () => {
    const html = view();
    expect(html).toContain("Reason from the admin");
    expect(html).toContain("Portfolio link is broken");
  });

  it("still explains the rejection when the admin left no reason", () => {
    expect(view({ reason: undefined })).toContain("did not leave a reason");
  });

  it("prefills bio and portfolio URL and asks for a message of up to 1000 characters", () => {
    const html = view({ form: { ...form, message: "hello" } });
    expect(html).toContain("I paint landscapes");
    expect(html).toMatch(/<input[^>]*value="https:\/\/example.org\/me"/);
    expect(html).toMatch(/<textarea[^>]*maxLength="1000"/);
    expect(html).toContain("5/1000");
    expect(html).toContain(">Resubmit for review<");
  });

  it("cannot send without a message, nor while sending", () => {
    expect(view()).toMatch(/<button[^>]*\sdisabled=""[^>]*>Resubmit for review/);
    expect(view({ form: { ...form, message: "   " } })).toMatch(/<button[^>]*\sdisabled=""[^>]*>Resubmit for review/);
    expect(view({ form: { ...form, message: "ok" } })).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>Resubmit for review/);
    expect(view({ form: { ...form, message: "ok" }, busy: true })).toMatch(/<button[^>]*\sdisabled=""[^>]*>Sending/);
  });

  it("points to the account page for name and photo and shows an error when sending failed", () => {
    const html = view({ error: "portfolioUrl must be a valid URL" });
    expect(html).toMatch(/<a[^>]*href="\/artist\/account"/);
    expect(html).toContain("portfolioUrl must be a valid URL");
  });
});
