import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InvitationListView, type InvitationItem } from "./InvitationList";

beforeEach(() => vi.stubGlobal("React", React));

const items: InvitationItem[] = [{ exhibition: { id: "e1", title: "Mùa thu", description: "Autumn light" }, hostName: "Lan" }];
const noop = () => {};
const view = (props: Partial<React.ComponentProps<typeof InvitationListView>> = {}) =>
  renderToStaticMarkup(<InvitationListView items={items} answered={{}} busyId={null} error={null} onRespond={noop} {...props} />);

describe("InvitationListView", () => {
  it("shows who invited you to what, with Accept and Decline named after the room", () => {
    const html = view();
    expect(html).toContain("Mùa thu");
    expect(html).toContain("Hosted by Lan");
    expect(html).toContain('aria-label="Accept the invitation to Mùa thu"');
    expect(html).toContain('aria-label="Decline the invitation to Mùa thu"');
    for (const button of html.match(/<button[^>]*>/g) ?? []) expect(button).toContain("min-h-11");
  });

  it("replaces the buttons with the result once answered", () => {
    const accepted = view({ answered: { e1: "accepted" } });
    expect(accepted).toContain("You joined this exhibition");
    expect(accepted).not.toContain("Accept the invitation");
    expect(accepted).toContain("/exhibitions/manage");
    expect(view({ answered: { e1: "declined" } })).toContain("You declined this invitation.");
  });

  it("blocks both answers while one is being sent", () => {
    const html = view({ busyId: "e1" });
    expect((html.match(/<button[^>]*\sdisabled=""/g) ?? []).length).toBe(2);
  });

  it("explains an empty inbox and shows a failure", () => {
    expect(view({ items: [] })).toContain("No invitations right now");
    expect(view({ error: "This exhibition is archived" })).toContain("This exhibition is archived");
  });
});

describe("InvitationListView inside the exhibitions page", () => {
  it("hides the link back to the exhibitions page once one is accepted, since the list already sits on it", () => {
    const html = renderToStaticMarkup(<InvitationListView items={[{ exhibition: { id: "e1", title: "Room", description: "" }, hostName: "Host" }]} answered={{ e1: "accepted" }} busyId={null} error={null} onRespond={() => {}} hideManageLink />);
    expect(html).not.toContain("Go to your exhibitions");
  });
});
