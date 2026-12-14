import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { glassPageBackdrop, isGlassLanding, roomIndexForPath, STAGE_ROOMS, STAGE_WIDTHS, stageCapability } from "./stage-rooms";

const clear = { reducedMotion: false, saveData: false };

describe("glassPageBackdrop", () => {
  it("gives each customer page group its room photo", () => {
    for (const p of ["/artworks/674c", "/collections/mood"]) expect(glassPageBackdrop(p)).toBe("artworks");
    expect(glassPageBackdrop("/artists/9")).toBe("artists");
    for (const p of ["/cart", "/checkout", "/checkout/success", "/checkout/bank", "/orders", "/saved"]) expect(glassPageBackdrop(p)).toBe("home");
    for (const p of ["/account", "/login", "/signup", "/forgot-password"]) expect(glassPageBackdrop(p)).toBe("exhibitions");
  });

  it("is null for the stage rooms, the artist and admin areas, exhibitions and deeper paths", () => {
    const none = ["/", "/artworks", "/artists", "/collections", "/artist/orders", "/artist/artworks/new", "/admin/users", "/exhibitions/vr", "/exhibitions/manage", "/artworks/a/b"];
    for (const p of none) expect(glassPageBackdrop(p), p).toBeNull();
  });
});

describe("isGlassLanding", () => {
  it("is an exhibition's own page, not the list, the manage pages or the demo", () => {
    for (const p of ["/exhibitions/vr", "/exhibitions/123", "/exhibitions/jonathan-mark-retrospective"]) expect(isGlassLanding(p)).toBe(true);
    for (const p of ["/exhibitions", "/exhibitions/manage", "/exhibitions/demo", "/exhibitions/manage/abc", "/exhibitions/vr/extra", "/artworks/abc", "/"]) expect(isGlassLanding(p)).toBe(false);
  });
});

describe("roomIndexForPath", () => {
  it("matches the four tab routes exactly", () => {
    expect(roomIndexForPath("/")).toBe(0);
    expect(roomIndexForPath("/artworks")).toBe(1);
    expect(roomIndexForPath("/artists")).toBe(2);
    expect(roomIndexForPath("/exhibitions")).toBe(3);
  });

  it("returns null for anything else", () => {
    for (const p of ["/artworks/abc", "/artworks?x=1", "/rooms/abc", "/collections/abc", "/admin"]) expect(roomIndexForPath(p)).toBeNull();
  });
});

describe("STAGE_ROOMS", () => {
  it("has copy, a cta label and an arch strictly inside the frame", () => {
    for (const r of STAGE_ROOMS) {
      for (const s of [r.kicker, r.title, r.text, r.cta.label]) expect(s).not.toBe("");
      for (const v of [r.arch.cx, r.arch.cy, r.arch.w, r.arch.h]) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
    }
  });

  it("has every photo variant in public/stage", () => {
    for (const r of STAGE_ROOMS)
      for (const w of STAGE_WIDTHS)
        for (const ext of ["avif", "webp"])
          expect(existsSync(join(process.cwd(), "public", `${r.image}-${w}.${ext}`))).toBe(true);
  });
});

describe("stageCapability", () => {
  it("fades for reduced motion and save-data", () => {
    expect(stageCapability({ ...clear, reducedMotion: true })).toBe("fade");
    expect(stageCapability({ ...clear, saveData: true })).toBe("fade");
  });

  it("is off on 2g connections", () => {
    expect(stageCapability({ ...clear, effectiveType: "2g" })).toBe("off");
    expect(stageCapability({ ...clear, effectiveType: "slow-2g" })).toBe("off");
  });

  it("is full when nothing limits it", () => {
    expect(stageCapability(clear)).toBe("full");
    expect(stageCapability({ ...clear, effectiveType: "4g" })).toBe("full");
  });

  it("lets off win over fade", () => {
    expect(stageCapability({ reducedMotion: true, saveData: true, effectiveType: "2g" })).toBe("off");
  });
});
