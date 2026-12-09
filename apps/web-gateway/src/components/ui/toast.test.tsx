import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Toast } from "./toast";

describe("Toast", () => {
  it("shows a success in green, announced politely", () => {
    const html = renderToStaticMarkup(<Toast kind="success" text="Exhibition published." onClose={() => {}} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("bg-green-700");
    expect(html).toContain("Exhibition published.");
  });

  it("shows a failure in red, announced as an alert", () => {
    const html = renderToStaticMarkup(<Toast kind="error" text="Could not save." onClose={() => {}} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("bg-red-700");
    expect(html).toContain("Could not save.");
  });
});
