import { describe, expect, it, vi } from "vitest";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { FITZ_PAINTING_MATERIAL_NAMES, neutralizeFitzPaintings } from "./fitz-neutral-paintings";

describe("Fitz neutral painting materials", () => {
  it("replaces painting materials only on the clone, preserving frame geometry and cached originals", () => {
    const painting = new MeshStandardMaterial({ map: new Texture() });
    painting.name = "PD.6-1984";
    const frame = new MeshStandardMaterial({ color: "gold" });
    frame.name = "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp82_PD.12-1972_201601_adn21_dc2";
    const source = new Group();
    const geometry = new BoxGeometry();
    source.add(new Mesh(geometry, [painting, frame]));
    const copy = source.clone(true);
    const cleanup = neutralizeFitzPaintings(copy);
    const mesh = copy.children[0] as Mesh<BoxGeometry, MeshStandardMaterial[]>;
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.material[0]).not.toBe(painting);
    expect(mesh.material[0].map).toBeNull();
    expect(mesh.material[1]).toBe(frame);
    expect((source.children[0] as Mesh).material).toEqual([painting, frame]);
    expect(painting.map).not.toBeNull();
    const disposed = vi.spyOn(mesh.material[0], "dispose");
    const originalDisposed = vi.spyOn(painting, "dispose");
    cleanup();
    expect(disposed).toHaveBeenCalledOnce();
    expect(originalDisposed).not.toHaveBeenCalled();
  });

  it("retains the frame texture on mixed materials and masks only its canvas region", () => {
    const original = new MeshStandardMaterial({ map: new Texture() });
    original.name = "nicholson_1_202105_mfj22_mas1";
    const mesh = new Mesh(new BoxGeometry(), original);
    const sourceCallback = original.onBeforeCompile;
    neutralizeFitzPaintings(mesh);
    const material = mesh.material;
    expect(material).not.toBe(original);
    expect(material.map).toBe(original.map);
    const shader = { fragmentShader: "#include <map_fragment>" };
    material.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain("canvasMask");
    expect(shader.fragmentShader).toContain("#include <map_fragment>");
    expect(shader.fragmentShader).toContain("0.165");
    expect(original.onBeforeCompile).toBe(sourceCallback);
  });

  it("uses an explicit allowlist that excludes room, furniture and frame-only materials", () => {
    expect(FITZ_PAINTING_MATERIAL_NAMES.has("PD.6-1984")).toBe(true);
    for (const name of ["98_walnut_wood_medium_color_DIFF", "suzanne-sacorafou-fig-4-completed-frame-slip-sm_copy", "Steel_Brushed_Stainless_1"]) {
      expect(FITZ_PAINTING_MATERIAL_NAMES.has(name)).toBe(false);
    }
  });
});
