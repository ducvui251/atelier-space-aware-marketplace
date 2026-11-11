import { expect, it } from "vitest";
import { textureImageUrl } from "./image-hosts";

it("asks the optimizer for a 1080 px, quality 85 texture of a remote artwork image", () => {
  const url = "https://images.metmuseum.org/CRDImages/as/original/DP1.jpg";
  expect(textureImageUrl(url)).toBe(`/_next/image?url=${encodeURIComponent(url)}&w=1080&q=85`);
});

it("serves a self-hosted image as is, and refuses a host the optimizer would reject", () => {
  expect(textureImageUrl("/img/met-import/a.jpg")).toBe("/img/met-import/a.jpg");
  expect(textureImageUrl("https://example.com/a.jpg")).toBeUndefined();
});

it("serves the dev slot-audit calibration image as is", () => {
  expect(textureImageUrl("/slot-audit/calibration.png")).toBe("/slot-audit/calibration.png");
});
