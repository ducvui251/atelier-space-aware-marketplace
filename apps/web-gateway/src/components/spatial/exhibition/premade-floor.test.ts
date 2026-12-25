import { expect, it } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { buildPremadeFloor, getPremadeFloor, HALLWYL_DOORWAY, walkPremadeFloor } from "./premade-floor";

it("bridges Hallwyl's measured threshold in both directions without widening the doorway", () => {
  const root = new Group(); root.userData.roomTemplateId = "hallwyl-museum-first-floor";
  const floor = buildPremadeFloor(root), p = HALLWYL_DOORWAY;
  const x = (p.minX + p.maxX) / 2;
  const across = walkPremadeFloor(floor, { x, z: p.minZ, elevation: p.fromY }, { x, z: p.maxZ });
  expect(across.z).toBe(p.maxZ); expect(across.elevation).toBeCloseTo(p.toY);
  const back = walkPremadeFloor(floor, across, { x, z: p.minZ });
  expect(back.z).toBe(p.minZ); expect(back.elevation).toBeCloseTo(p.fromY);
  expect(floor.height(p.minX - 0.1, 7.2, 0.1)).toBeNull();
  floor.dispose();
});

it("does not treat scanned Hallwyl chairs as walkable floor", () => {
  const root = new Group(); root.userData.roomTemplateId = "hallwyl-museum-first-floor";
  const ground = new Mesh(new BoxGeometry(4, 0.1, 4), new MeshBasicMaterial()); ground.position.y = 0.05; root.add(ground);
  const chair = new Mesh(new BoxGeometry(1, 0.1, 1), new MeshBasicMaterial()); chair.position.y = 0.4; root.add(chair);
  const floor = buildPremadeFloor(root);
  expect(floor.height(0, 0, 0.1)).toBeCloseTo(0.1);
  floor.dispose();
});

it("walks across Fitz parquet, rug and trim while ignoring raised furniture", () => {
  const root = new Group();
  root.userData.roomTemplateId = "gallery-3-fitz-favourites";
  const parquet = new MeshBasicMaterial();
  parquet.name = "12_light_parquet_texture-seamless";
  const ground = new Mesh(new BoxGeometry(4, 0.1, 4), parquet);
  ground.position.y = -0.05;
  const rug = new MeshBasicMaterial({ name: "49-226106-381x300-01" });
  const rugFloor = new Mesh(new BoxGeometry(2, 0.1, 4), rug);
  rugFloor.position.set(3, -0.05, 0);
  const trim = new MeshBasicMaterial({ name: "98_walnut_wood_medium_color_DIFF" });
  const trimFloor = new Mesh(new BoxGeometry(1, 0.1, 4), trim);
  trimFloor.position.set(4.5, -0.05, 0);
  const furniture = new Mesh(new BoxGeometry(1, 0.1, 1), trim);
  furniture.position.y = 0.25;
  root.add(ground, rugFloor, trimFloor, furniture);
  const floor = buildPremadeFloor(root);
  expect(floor.height(0, 0, 0)).toBeCloseTo(0);
  expect(walkPremadeFloor(floor, { x: 0, z: 0, elevation: 0 }, { x: 4.8, z: 0 }).x).toBeCloseTo(4.8);
  expect(floor.height(-5, 0, 0)).toBeCloseTo(0);
  expect(floor.height(-5, 3.5, 0)).toBeNull();
  floor.dispose();
});

it("walks up and back down model stairs, including a long click across multiple treads", () => {
  const root = new Group();
  for (let index = 0; index < 7; index++) {
    const tread = new Mesh(new BoxGeometry(2, 0.1, 0.5), new MeshBasicMaterial());
    tread.position.set(0, index * 0.2 - 0.05, index * 0.5);
    root.add(tread);
  }
  const floor = buildPremadeFloor(root);
  const start = { x: 0, z: 0, elevation: 0 };
  const up = walkPremadeFloor(floor, start, { x: 0, z: 3 });
  expect(up.z).toBe(3);
  expect(up.elevation).toBeCloseTo(1.2);
  const down = walkPremadeFloor(floor, up, { x: 0, z: 0 });
  expect(down.z).toBe(0);
  expect(down.elevation).toBeCloseTo(0);
  floor.dispose();
});

it("respects model transforms and ignores a ceiling above the walking surface", () => {
  const root = new Group(); root.position.set(2, -0.3, 4);
  root.add(new Mesh(new BoxGeometry(4, 0.1, 4), new MeshBasicMaterial()));
  const ceiling = new Mesh(new BoxGeometry(4, 0.1, 4), new MeshBasicMaterial()); ceiling.position.y = 3; root.add(ceiling);
  const floor = buildPremadeFloor(root);
  expect(floor.height(2, 4, 0, true)).toBeCloseTo(-0.25);
  expect(floor.height(20, 4, 0)).toBeNull();
  floor.dispose();
});

it("stops at an unsupported edge and does not climb a tall obstacle", () => {
  const root = new Group();
  const lower = new Mesh(new BoxGeometry(2, 0.1, 1), new MeshBasicMaterial()); lower.position.y = -0.05; root.add(lower);
  const tall = new Mesh(new BoxGeometry(2, 0.1, 1), new MeshBasicMaterial()); tall.position.set(0, 0.95, 1); root.add(tall);
  const floor = buildPremadeFloor(root);
  const result = walkPremadeFloor(floor, { x: 0, z: 0, elevation: 0 }, { x: 0, z: 2 });
  expect(result.z).toBeLessThanOrEqual(0.5);
  expect(result.elevation).toBeCloseTo(0);
  expect(getPremadeFloor(undefined)).toBeNull();
  floor.dispose();
});
