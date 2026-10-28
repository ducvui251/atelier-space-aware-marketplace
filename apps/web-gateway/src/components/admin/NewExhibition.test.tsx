import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExhibitionKindChoice } from "./NewExhibition";

beforeEach(() => vi.stubGlobal("React", React));

const view = (props: Partial<React.ComponentProps<typeof ExhibitionKindChoice>> = {}) => renderToStaticMarkup(<ExhibitionKindChoice creating={false} error={null} onChoose={() => {}} {...props} />);

describe("ExhibitionKindChoice", () => {
  it("offers a curated and a group exhibition, each with its explanation", () => {
    const html = view();
    for (const text of ["Curated Exhibition", "Choose your images and arrange the gallery yourself.", "Group Exhibition", "verified artists contribute"]) expect(html).toContain(text);
    expect(html.match(/<button/g)).toHaveLength(2);
  });

  it("blocks both options while a draft is being made, so one click makes one exhibition", () => {
    const html = view({ creating: true });
    expect(html.match(/<button[^>]*\sdisabled=""/g)).toHaveLength(2);
  });

  it("shows why creating failed", () => {
    expect(view({ error: "Could not create exhibition. Please try again." })).toContain("Could not create exhibition. Please try again.");
  });
});
