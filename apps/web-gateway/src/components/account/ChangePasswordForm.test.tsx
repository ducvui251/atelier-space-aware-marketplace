import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: "a" }));
import { ChangePasswordForm } from "./ChangePasswordForm";

beforeEach(() => vi.stubGlobal("React", React));

it("offers Forgot password? right under the current-password box, for someone who no longer remembers it", () => {
  const html = renderToStaticMarkup(<ChangePasswordForm />);
  expect(html).toContain('href="/forgot-password"');
  expect(html).toContain("Forgot password?");
  expect(html.indexOf("Current password")).toBeLessThan(html.indexOf("Forgot password?"));
  expect(html.indexOf('type="password"')).toBeLessThan(html.indexOf("Forgot password?")); // after the box, not beside its label
  expect(html.indexOf("Forgot password?")).toBeLessThan(html.indexOf("New password")); // before the next field
});

it("asks for the current password and the new one twice, and lets the browser offer to save the new one", () => {
  const html = renderToStaticMarkup(<ChangePasswordForm />);
  for (const label of ["Current password", "New password", "Confirm new password"]) expect(html).toContain(label);
  expect(html.match(/type="password"/g)).toHaveLength(3);
  expect(html.match(/autoComplete="current-password"/gi)).toHaveLength(1);
  expect(html.match(/autoComplete="new-password"/gi)).toHaveLength(2);
  expect(html).toContain("signed out");
  expect(html).not.toContain('role="alert"');
  expect(html).not.toContain('role="status"');
});
