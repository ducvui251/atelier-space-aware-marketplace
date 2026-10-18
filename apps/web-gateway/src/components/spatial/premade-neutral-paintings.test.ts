import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture } from "three";
import maskFiles from "./premade-painting-masks.json";
import { neutralizeAtlasPaintings } from "./premade-neutral-paintings";

describe("premade atlas painting masks", () => {
  it.each([MeshStandardMaterial, MeshBasicMaterial])("masks matching lit and unlit materials on clones and preserves shared source textures (%s)", MaterialType => {
    const painting = new MaterialType({ map: new Texture() });
    painting.name = "atlas";
    const furniture = new MeshStandardMaterial({ map: new Texture() });
    furniture.name = "furniture";
    const source = new Group();
    source.add(new Mesh(new BoxGeometry(), [painting, furniture]), new Mesh(new BoxGeometry(), painting));
    const copy = source.clone(true), mask = new Texture();
    const cleanup = neutralizeAtlasPaintings(copy, new Map([["atlas", mask]]));
    const materials = (copy.children[0] as Mesh).material as MeshStandardMaterial[];
    expect(materials[0]).not.toBe(painting);
    expect(materials[0].map).toBe(painting.map);
    expect(materials[1]).toBe(furniture);
    expect((copy.children[1] as Mesh).material).toBe(materials[0]);
    expect((source.children[0] as Mesh).material).toEqual([painting, furniture]);
    const shader = { uniforms: {} as Record<string, unknown>, fragmentShader: "#include <map_fragment>" };
    materials[0].onBeforeCompile(shader as never, {} as never);
    expect(shader.uniforms.paintingMask).toEqual({ value: mask });
    expect(shader.fragmentShader).toContain("texture2D(paintingMask, vMapUv)");
    expect(shader.fragmentShader).toContain("#include <map_fragment>");
    const disposed = vi.spyOn(materials[0], "dispose"), sourceDisposed = vi.spyOn(painting, "dispose"), maskDisposed = vi.spyOn(mask, "dispose");
    cleanup();
    expect(disposed).toHaveBeenCalledOnce();
    expect(sourceDisposed).not.toHaveBeenCalled();
    expect(maskDisposed).not.toHaveBeenCalled();
  });

  it.each(Object.entries(maskFiles))("ships valid bounded masks matching %s model materials", (template, files) => {
    const glb = readFileSync(new URL(`../../../public/pre-made-models/${template}.glb`, import.meta.url));
    const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const materialNames = gltf.materials.map((material: { name: string }) => material.name);
    expect(Object.keys(files).length).toBeGreaterThan(0);
    for (const [name, path] of Object.entries(files)) {
      expect(materialNames).toContain(name);
      const png = readFileSync(new URL(`../../../public${path}`, import.meta.url));
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(template === "the-picture-gallery" ? 2048 : 1024);
      expect(png.readUInt32BE(20)).toBe(png.readUInt32BE(16));
    }
  });
});
