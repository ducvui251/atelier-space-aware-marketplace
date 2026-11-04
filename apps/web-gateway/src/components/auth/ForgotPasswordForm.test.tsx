import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

beforeEach(() => vi.stubGlobal("React", React));

it("starts by asking only for the e-mail address, with a button that sends the code", () => {
  const html = renderToStaticMarkup(<ForgotPasswordForm />);
  expect(html).toContain("Email");
  expect(html).toContain("Send code");
  expect(html).toContain('autoComplete="email"');
  expect(html).not.toContain("Reset password");
  expect(html).not.toContain('type="password"');
});
