import { describe, expect, it } from "vitest";
import { citiesOf, statesOf } from "./geo";

describe("address regions", () => {
  it("lists Vietnam's 34 provinces by name", async () => {
    const states = await statesOf("VN");
    expect(states).toHaveLength(34);
    expect(states.find((s) => s.name === "Đà Nẵng")?.value).toBe("Đà Nẵng");
  });

  it("keeps the postal abbreviation where carriers need it, and lists that state's cities", async () => {
    const california = (await statesOf("US")).find((s) => s.name === "California");
    expect(california?.value).toBe("CA");
    expect(await citiesOf("US", california!.code)).toContain("San Francisco");
  });

  it("answers nothing for a country or state it does not know", async () => {
    expect(await statesOf("ZZ")).toEqual([]);
    expect(await citiesOf("US", "../..")).toEqual([]);
  });
});
