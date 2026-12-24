import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import ts from "typescript";

it("point previews update only their own camera", () => {
  const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const preview = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "GuidedCameraPreview")!;
  let frame = "";
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === "useFrame") frame = node.arguments[0].getText(source);
    ts.forEachChild(node, visit);
  }
  visit(preview);
  const editorCamera = { position: { set: vi.fn() } };
  const previewCamera = { position: { set: vi.fn() }, rotation: { set: vi.fn(), order: "" }, updateMatrixWorld: vi.fn() };
  const point = { id: "viewer-start", position: [17, -12], height: 1.8, yaw: 1, pitch: 0, roll: 0 };
  const run = new Function("previewCameraRef", "camera", "rotationRef", "point", "level", `return (${frame})`);
  run({ current: previewCamera }, editorCamera, { current: point }, point, { elevation: 4 })();
  expect(previewCamera.position.set).toHaveBeenCalledWith(17, 5.8, -12);
  expect(editorCamera.position.set).not.toHaveBeenCalled();
  expect(() => run({ current: null }, editorCamera, { current: point }, point, { elevation: 4 })()).not.toThrow();
});

describe("framed point camera shortcuts", () => {
  it("switches modes only for a framed point outside text fields", () => {
    const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let handler = "";
    function visit(node: ts.Node) {
      if (ts.isVariableDeclaration(node) && node.name.getText(source) === "handleKeyDown" && node.initializer) handler = node.initializer.getText(source);
      ts.forEachChild(node, visit);
    }
    visit(source);
    handler = ts.transpileModule(`const handler = ${handler}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^const handler = /, "").replace(/;\s*$/, "");
    const changeMode = vi.fn();
    class Element {
      isContentEditable = false;
      constructor(private input = false) {}
      matches() { return this.input; }
    }
    const run = (key: string, framed = true, target = new Element(), modifiers = {}) => {
      const event = { key, target, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...modifiers };
      new Function("onGuidedCameraModeChange", "onDeselectGuidedPoint", "guidedCameraPoint", "HTMLElement", `return (${handler})`)(changeMode, vi.fn(), framed ? {} : null, Element)(event);
      return event;
    };
    expect(run("w").preventDefault).toHaveBeenCalled();
    expect(changeMode).toHaveBeenLastCalledWith("translate");
    expect(run("E").stopPropagation).toHaveBeenCalled();
    expect(changeMode).toHaveBeenLastCalledWith("rotate");
    changeMode.mockClear();
    run("w", false);
    run("e", true, new Element(true));
    run("w", true, Object.assign(new Element(), { isContentEditable: true }));
    run("e", true, new Element(), { ctrlKey: true });
    run("a");
    expect(changeMode).not.toHaveBeenCalled();
  });
});


it("switches selected artwork and uploaded image controls with W/E", () => {
  const source = ts.createSourceFile("content.tsx", readFileSync("src/components/exhibition-editor/AddContentStep.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler = "";
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "handleKeyDown" && node.initializer?.getText(source).includes("setTransformMode")) handler = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  handler = ts.transpileModule(`const handler = ${handler}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^const handler = /, "").replace(/;\s*$/, "");
  const setMode = vi.fn();
  class Element { tagName = "DIV"; isContentEditable = false; }
  const run = (key: string, artwork: string | null, image: string | null, target = new Element(), previewMode = false) => {
    const callback = new Function("previewMode", "busy", "selectedPlacementId", "selectedUploadedImageId", "HTMLElement", "setIsPickingRotationPivot", "setTransformMode", "removeSelectedUploadedImage", "removeSelected", `return (${handler})`)(previewMode, false, artwork, image, Element, vi.fn(), setMode, vi.fn(), vi.fn());
    callback({ key, target, preventDefault: vi.fn() });
  };
  run("w", "artwork", null);
  expect(setMode).toHaveBeenLastCalledWith("translate");
  run("e", null, "image");
  expect(setMode).toHaveBeenLastCalledWith("rotate");
  setMode.mockClear();
  run("w", "artwork", null, new Element(), true);
  run("e", null, "image", new Element(), true);
  run("w", null, null);
  run("e", "artwork", null, Object.assign(new Element(), { tagName: "INPUT" }));
  expect(setMode).not.toHaveBeenCalled();
});


it("keeps the point preview on a separate canvas and stops when the main canvas loses context", () => {
  const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const canvases: string[] = [];
  let handler = "";
  function visit(node: ts.Node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "Canvas") canvases.push(node.getText(source));
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "handleContextLost") handler = node.initializer!.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  expect(canvases).toHaveLength(2);
  expect(canvases[0]).toContain("<ExhibitionEditorScene");
  expect(canvases[0]).not.toContain("<GuidedCameraPreview");
  expect(canvases[1]).toContain("<GuidedCameraPreview");
  const compiled = ts.transpileModule(`const handler = ${handler}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const setContextLost = vi.fn();
  const preventDefault = vi.fn();
  new Function("setContextLost", `${compiled}; return handler`)(setContextLost)({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(setContextLost).toHaveBeenCalledWith(true);
});


it("clears selection on empty-space clicks without cancelling placement or orbit", () => {
  const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler = "";
  function visit(node: ts.Node) {
    if (ts.isJsxAttribute(node) && node.name.getText(source) === "onPointerMissed" && node.initializer && ts.isJsxExpression(node.initializer)) handler = node.initializer.expression!.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  const onDeselect = vi.fn();
  const run = (event = { button: 0, altKey: false }, options = {}) => new Function("props", `return (${handler})`)({ onDeselect, ...options })(event);
  run();
  expect(onDeselect).toHaveBeenCalledOnce();
  onDeselect.mockClear();
  run({ button: 2, altKey: false });
  run({ button: 0, altKey: true });
  run(undefined, { groundPlacementEnabled: true });
  run(undefined, { rotationPivotPicking: true });
  expect(onDeselect).not.toHaveBeenCalled();
});


it("preserves a camera drag through height-preview rerenders and synchronizes committed moves", () => {
  const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let objectDeclaration = "";
  let syncEffect = "";
  const context: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "cameraObject") objectDeclaration = node.getText(source);
    if (ts.isVariableDeclaration(node) && (
      node.name.getText(source) === "[pointX, pointZ]" ||
      node.name.getText(source) === "pointX" || node.name.getText(source) === "pointZ" ||
      node.name.getText(source) === "{ id: pointId, yaw, pitch, roll, height }"
    )) context.push(`const ${node.getText(source)};`);
    if (ts.isCallExpression(node) && node.expression.getText(source) === "useEffect" && node.arguments[0]?.getText(source).includes("cameraRotationRef.current =")) syncEffect = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  let memoDeps: unknown[] | undefined;
  let effectDeps: unknown[] | undefined;
  let memoObject: unknown;
  const equal = (a: unknown[] | undefined, b: unknown[]) => a?.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const useMemo = (create: () => unknown, deps: unknown[]) => {
    if (!equal(memoDeps, deps)) { memoObject = create(); memoDeps = deps; }
    return memoObject;
  };
  const useEffect = (effect: () => void, deps: unknown[]) => {
    if (!equal(effectDeps, deps)) { effectDeps = deps; effect(); }
  };
  const THREE = { Object3D: class { position = { set: vi.fn() }; rotation = { order: "", set: vi.fn() }; } };
  const cameraRotationRef = { current: {} as Record<string, unknown> };
  // The memo and synchronization effect belong to different component scopes.
  const memoContext = context.filter((c) => c.includes("= point.position")).join(" ");
  const effectContext = context.filter((c) => !c.includes("= point.position")).join(" ");
  const code = ts.transpileModule(`const object = (() => { ${memoContext} const ${objectDeclaration}; return cameraObject; })(); ${effectContext} ${syncEffect}; return object;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const render = new Function("point", "guidedCameraPoint", "elevation", "THREE", "useMemo", "useEffect", "cameraRotationRef", code);
  const point = { id: "point", position: [0, 2.5], height: 1.6, yaw: 0, pitch: 0, roll: 0 };
  const object = render(point, point, 0, THREE, useMemo, useEffect, cameraRotationRef);
  cameraRotationRef.current = { pointId: "point", position: [4, -3], height: 1.6, yaw: 0, pitch: 0, roll: 0 };
  const rerendered = { ...point, position: [...point.position] };
  expect(render(rerendered, rerendered, 0, THREE, useMemo, useEffect, cameraRotationRef)).toBe(object);
  expect(cameraRotationRef.current.position).toEqual([4, -3]);
  const committed = { ...point, position: [4, -3] };
  const updatedObject = render(committed, committed, 0, THREE, useMemo, useEffect, cameraRotationRef);
  expect(updatedObject.position.set).toHaveBeenCalledWith(4, 1.6, -3);
  expect(cameraRotationRef.current.position).toEqual([4, -3]);
});
