import { expect, it } from "vitest";
import { layoutLabels } from "./layout-labels";

const presets = [{ id: "living", name: "Living Room" }];

it("shows the artwork's title until the layout is renamed, then the chosen name and still the room", () => {
  expect(layoutLabels({ name: "Living Room", roomType: "living" }, "Old Pat", presets)).toEqual({ title: "Old Pat", roomName: "Living Room" });
  expect(layoutLabels({ name: "Sofa wall", roomType: "living" }, "Old Pat", presets)).toEqual({ title: "Sofa wall", roomName: "Living Room" });
});
