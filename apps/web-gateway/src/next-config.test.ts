import { expect, it } from "vitest";
import config from "../next.config";

it("redirects the retired studio URL to the exhibition editor", async () => {
  expect(await config.redirects?.()).toEqual([
    { source: "/exhibitions/manage/:id/studio", destination: "/exhibitions/manage/:id", permanent: false },
  ]);
});
