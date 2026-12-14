import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileAccount } from "./MobileAccount";

const user = { id: "u", fullName: "Vui", email: "v@x.test", role: "buyer" } as never;

describe("MobileAccount", () => {
  it("offers sign in to a visitor", () => {
    expect(renderToStaticMarkup(<MobileAccount user={null} onSignOut={() => {}} />)).toContain('href="/login"');
  });

  it("gives a buyer their account, orders and sign out", () => {
    const out = renderToStaticMarkup(<MobileAccount user={user} onSignOut={() => {}} />);
    expect(out).toContain('href="/account"');
    expect(out).toContain('href="/orders"');
    expect(out).toContain("Sign out");
  });
});
