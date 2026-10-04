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
  const run = (key: string, artwork: string | null, image: string | null, target = new Element()) => {
    const callback = new Function("busy", "selectedPlacementId", "selectedUploadedImageId", "HTMLElement", "setIsPickingRotationPivot", "setTransformMode", "removeSelectedUploadedImage", "removeSelected", `return (${handler})`)(false, artwork, image, Element, vi.fn(), setMode, vi.fn(), vi.fn());
    callback({ key, target, preventDefault: vi.fn() });
  };
  run("w", "artwork", null);
  expect(setMode).toHaveBeenLastCalledWith("translate");
  run("e", null, "image");
  expect(setMode).toHaveBeenLastCalledWith("rotate");
  setMode.mockClear();
  run("w", null, null);
  run("e", "artwork", null, Object.assign(new Element(), { tagName: "INPUT" }));
  expect(setMode).not.toHaveBeenCalled();
});


it("shares one canvas with the point preview and stops on context loss", () => {
  const source = ts.createSourceFile("viewport.tsx", readFileSync("src/components/exhibition-editor/ExhibitionEditorViewport.tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let canvases = 0;
  let handler = "";
  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === "Canvas") canvases++;
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "handleContextLost") handler = node.initializer!.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  expect(canvases).toBe(1);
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
