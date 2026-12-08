import { describe, expect, it } from "vitest";
import { MAX_DOMINANT_COLORS, MOVEMENT_STYLES, SUBJECT_STYLES, canonicalStyles, TECHNIQUE_STYLES, isTechniqueStyle, mediumFromStyles, orientationFor, styleGroups } from "./artwork-options";

describe("mediumFromStyles", () => {
  it("is how the work is made, taken from the technique styles picked: no separate Medium box to fill in", () => {
    expect(mediumFromStyles(["Oil Painting"])).toBe("Oil painting");
    expect(mediumFromStyles(["Oil Painting", "Landscape"])).toBe("Oil painting"); // a subject says nothing about the medium
    expect(mediumFromStyles(["Photography"])).toBe("Photography");
  });

  it("names every technique picked, the first with a capital", () => {
    expect(mediumFromStyles(["Ink Painting", "Watercolor"])).toBe("Ink painting, watercolor");
    expect(mediumFromStyles(["Watercolor", "Landscape", "Gouache"])).toBe("Watercolor, gouache");
  });

  it("is empty when no technique is picked, and never longer than the API's 100 characters", () => {
    expect(mediumFromStyles([])).toBe("");
    expect(mediumFromStyles(["Landscape", "Portrait"])).toBe("");
    expect(mediumFromStyles([...TECHNIQUE_STYLES]).length).toBeLessThanOrEqual(100);
  });

  it("reads styles whatever their capitals and counts one picked twice once", () => {
    expect(mediumFromStyles(["oil painting", "Oil Painting"])).toBe("Oil painting");
  });
});

describe("isTechniqueStyle", () => {
  it("tells how-it-is-made styles from subject styles, in any capitals", () => {
    expect(isTechniqueStyle("Tempera")).toBe(true);
    expect(isTechniqueStyle("tempera")).toBe(true);
    expect(isTechniqueStyle("Landscape")).toBe(false);
    expect(isTechniqueStyle("Rococo")).toBe(false);
  });
});

describe("canonicalStyles", () => {
  it("spells known styles the way the lists do and drops repeats, so a chip shows as picked whatever the old capitals", () => {
    expect(canonicalStyles(["abstract", "Abstract", " oil painting "])).toEqual(["Abstract", "Oil Painting"]);
  });

  it("keeps a style that is on neither list, as it was", () => {
    expect(canonicalStyles(["Vorticism", ""])).toEqual(["Vorticism"]);
  });
});

describe("styleGroups", () => {
  it("offers styles in three groups: how it is made, what it shows or feels like, and its art movement", () => {
    const groups = styleGroups([]);
    expect(groups.technique).toEqual([...TECHNIQUE_STYLES]);
    expect(groups.subject).toEqual([...SUBJECT_STYLES]);
    expect(groups.movement).toEqual([...MOVEMENT_STYLES]);
  });

  it("keeps a style an older artwork already has under subject, even when it is not on the list", () => {
    expect(styleGroups(["Oil Painting", "Vorticism"]).subject).toEqual([...SUBJECT_STYLES, "Vorticism"]);
  });

  it("does not list 'abstract' twice when an older artwork spelled it in lower case, nor move a technique into subject", () => {
    const groups = styleGroups(["abstract", "tempera"]);
    expect(groups.subject.filter((style) => style.toLowerCase() === "abstract")).toHaveLength(1);
    expect(groups.subject.map((style) => style.toLowerCase())).not.toContain("tempera");
  });

  it("has no duplicates, not even ones that differ only in capitals", () => {
    const all = [...TECHNIQUE_STYLES, ...SUBJECT_STYLES, ...MOVEMENT_STYLES].map((style) => style.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("orientationFor", () => {
  it("is decided by the two sizes, so nobody has to say it twice", () => {
    expect(orientationFor(40, 60)).toBe("portrait");
    expect(orientationFor(60, 40)).toBe("landscape");
  });

  it("calls a nearly equal pair square (the short side is at least 95% of the long one)", () => {
    expect(orientationFor(50, 50)).toBe("square");
    expect(orientationFor(50, 52)).toBe("square");
    expect(orientationFor(50, 60)).toBe("portrait");
  });

  it("answers something sensible while a size is still empty", () => {
    expect(orientationFor(0, 0)).toBe("portrait");
    expect(orientationFor(Number.NaN, 40)).toBe("portrait");
  });
});

it("allows up to three dominant colours, the same as the colour script", () => {
  expect(MAX_DOMINANT_COLORS).toBe(3);
});
