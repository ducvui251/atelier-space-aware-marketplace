import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { ChangePasswordForm } from "./ChangePasswordForm";

beforeEach(() => vi.stubGlobal("React", React));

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
