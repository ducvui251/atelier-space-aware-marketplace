import { expect, it } from "vitest";
import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture } from "three";
import { lightRoundGalleryMaterials } from "./gallery-lit-baked-materials";

it("preserves baked textures and shared source materials while enabling wall illumination", () => {
  const texture = new Texture();
  const wall = new MeshBasicMaterial({ name: "FloorAndWalls_Baked_trans", map: texture });
  const canvas = new MeshBasicMaterial({ name: "Image_H_01__neutral_canvas", map: texture });
  const source = new Group();
  source.add(new Mesh(undefined, wall), new Mesh(undefined, canvas));
  const copy = source.clone(true);
  const dispose = lightRoundGalleryMaterials(copy);
  const replacement = (copy.children[0] as Mesh).material as MeshStandardMaterial;
  expect(replacement).toBeInstanceOf(MeshStandardMaterial);
  expect(replacement.map).toBe(texture);
  expect(replacement.emissiveMap).toBe(texture);
  expect((source.children[0] as Mesh).material).toBe(wall);
  expect((copy.children[1] as Mesh).material).toBe(canvas);
  dispose();
  expect((copy.children[0] as Mesh).material).toBe(wall);
});
