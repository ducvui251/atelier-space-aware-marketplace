import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrivateGroupContributionsView, PrivateGroupMembersView, PrivateGroupOpenHint, type MemberRow } from "./PrivateGroupSettings";

beforeEach(() => vi.stubGlobal("React", React));

const member = (artistId: string, status: MemberRow["status"], displayName = `Artist ${artistId}`): MemberRow => ({ artistId, status, displayName, invitedAt: "2026-10-27T10:00:00Z" });
const noop = () => {};
const view = (props: Partial<React.ComponentProps<typeof PrivateGroupMembersView>> = {}) =>
  renderToStaticMarkup(<PrivateGroupMembersView members={[member("1", "accepted"), member("2", "invited")]} candidates={[]} search="" onSearch={noop} canInvite busy={false} error={null} onInvite={noop} onRemove={noop} {...props} />);

describe("PrivateGroupMembersView", () => {
  it("shows the seats used and every member with a status word and icon", () => {
    const html = view();
    expect(html).toContain("3 of 6 seats used");
    expect(html).toContain("Artist 1");
    expect(html).toContain("Joined");
    expect(html).toContain("Invited");
    expect(html).toContain("<svg");
  });

  it("names each action for the person it affects, with a comfortable touch target", () => {
    const html = view();
    expect(html).toContain('aria-label="Remove Artist 1"');
    expect(html).toContain('aria-label="Withdraw invitation to Artist 2"');
    for (const button of html.match(/<button[^>]*>/g) ?? []) expect(button).toContain("min-h-11");
  });

  it("offers matching artists to invite once something is typed", () => {
    const html = view({ search: "ma", candidates: [{ id: "9", displayName: "Maria Wood" }] });
    expect(html).toContain("Invite Maria Wood");
    expect(view({ search: "zz" })).toContain("No verified artist matches that name.");
    expect(view()).not.toContain("Invite Maria Wood");
  });

  it("explains instead of offering invitations when all six seats are used", () => {
    const html = view({ canInvite: false });
    expect(html).toContain("All 6 seats are in use");
    expect(html).not.toContain("Invite an artist");
  });

  it("keeps people who declined or left in the list without an action", () => {
    const html = view({ members: [member("3", "declined"), member("4", "left")] });
    expect(html).toContain("Declined");
    expect(html).toContain("Left");
    expect(html).not.toContain("Remove Artist 3");
  });

  it("disables the actions while a request is running and shows an error", () => {
    const html = view({ busy: true, error: "A private group has at most 6 artists, host included" });
    expect((html.match(/<button[^>]*\sdisabled=""/g) ?? []).length).toBeGreaterThan(0);
    expect(html).toContain('role="alert"');
    expect(html).toContain("at most 6 artists");
  });
});

describe("PrivateGroupOpenHint", () => {
  it("tells the host what is still needed before the room can open", () => {
    expect(renderToStaticMarkup(<PrivateGroupOpenHint accepted={0} />)).toContain("wait for them to accept");
    expect(renderToStaticMarkup(<PrivateGroupOpenHint accepted={1} />)).toContain("Ready");
  });
});

describe("PrivateGroupContributionsView", () => {
  it("lists the artworks that can be taken down, with the reasons", () => {
    const html = renderToStaticMarkup(<PrivateGroupContributionsView items={[{ placementId: "p1", title: "Blue Hour · Maria" }]} busy={false} error={null} onRemove={noop} />);
    expect(html).toContain("Blue Hour · Maria");
    expect(html).toContain("Unsuitable position");
    expect(html).toContain("Unsuitable artwork");
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Take down artwork/);
  });

  it("says so when the room is still empty", () => {
    expect(renderToStaticMarkup(<PrivateGroupContributionsView items={[]} busy={false} error={null} onRemove={noop} />)).toContain("No artworks have been added yet.");
  });
});
