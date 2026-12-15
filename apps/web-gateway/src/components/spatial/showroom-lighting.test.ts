import { describe, expect, it } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderLib } from "three";
import { GALLERY_ARTWORK_SLOTS } from "@atelier/contracts";
import { applyShowroomMaterials, createShowroomUniforms, setShowroomCones, showroomCone } from "./showroom-lighting";

const room = () => {
  const basic = new MeshBasicMaterial({ name: "wall" });
  const standard = new MeshStandardMaterial({ name: "lamp", emissive: "#ffffff", emissiveIntensity: 2 });
  const root = new Group();
  root.add(new Mesh(new BoxGeometry(), basic), new Mesh(new BoxGeometry(), standard), new Mesh(new BoxGeometry(), basic));
  const materials = () => root.children.map(child => (child as Mesh).material);
  return { root, basic, standard, materials };
};

describe("showroom lighting", () => {
  it("aims a downlight from above and in front of the painting", () => {
    const slot = GALLERY_ARTWORK_SLOTS["vr-gallery-product-painting"][0];
    const cone = showroomCone({ ...slot }, 3);
    expect(cone.origin.y).toBeGreaterThan(slot.center[1] + 3 + slot.height / 2);
    expect(cone.direction.y).toBeLessThan(-0.5);
    expect(cone.direction.x * slot.normal[0] + cone.direction.z * slot.normal[1]).toBeLessThan(0);
    expect(cone.cosOuter).toBeLessThan(cone.cosInner);
  });

  it("works on copies of the room materials and puts the originals back", () => {
    const { root, basic, standard, materials } = room();
    const restore = applyShowroomMaterials(root, createShowroomUniforms());
    const [first, second, third] = materials();
    expect(first).not.toBe(basic);
    expect(second).toBe(standard);
    expect(third).toBe(first);
    restore();
    expect(materials()).toEqual([basic, standard, basic]);
  });

  it("adds the wash to an unlit material's shader and keeps its earlier shader hook", () => {
    const { root, basic, materials } = room();
    basic.onBeforeCompile = shader => { shader.fragmentShader = `// earlier\n${shader.fragmentShader}`; };
    const uniforms = createShowroomUniforms();
    applyShowroomMaterials(root, uniforms);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
    (materials()[0] as MeshBasicMaterial).onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain("// earlier");
    expect(shader.fragmentShader).toContain("outgoingLight *= mix(0.25, 1.0, showroomIntensityScale)");
    expect(shader.fragmentShader).toContain("showroomWash * showroomIntensityScale");
    expect(shader.uniforms.showroomIntensityScale).toBe(uniforms.showroomIntensityScale);
    expect(shader.vertexShader).toContain("vShowroomPosition = ");
    expect(shader.uniforms.showroomCount).toBe(uniforms.showroomCount);
  });

  it("updates the downlight wash and preserves baked emissive lighting", () => {
    const { root, materials } = room();
    const uniforms = createShowroomUniforms();
    applyShowroomMaterials(root, uniforms);
    const cones = [showroomCone(GALLERY_ARTWORK_SLOTS["vr-gallery-product-painting"][0], 0)];
    setShowroomCones(uniforms, []);
    expect(uniforms.showroomCount.value).toBe(0);
    expect((materials()[1] as MeshStandardMaterial).emissiveIntensity).toBe(2);
    setShowroomCones(uniforms, cones);
    expect(uniforms.showroomCount.value).toBe(1);
    expect((materials()[1] as MeshStandardMaterial).emissiveIntensity).toBe(2);
  });
});
