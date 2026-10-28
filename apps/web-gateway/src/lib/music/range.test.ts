import { describe, expect, it } from "vitest";
import { parseRange } from "./range";

describe("parseRange", () => {
  it("reads an open-ended, a bounded and a suffix range", () => {
    expect(parseRange("bytes=0-", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=10-19", 1000)).toEqual({ start: 10, end: 19 });
    expect(parseRange("bytes=-500", 1000)).toEqual({ start: 500, end: 999 });
  });

  it("clamps an end past the file", () => {
    expect(parseRange("bytes=900-99999", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
  });

  it("is unsatisfiable when it starts at or past the end", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=9999999-", 1000)).toBe("unsatisfiable");
  });

  it("serves the whole file (null) when the header is missing, malformed or asks for several ranges", () => {
    for (const header of [null, "", "garbage", "bytes=5-2", "bytes=a-b", "bytes=0-1,5-6", "items=0-1"]) expect(parseRange(header, 1000)).toBeNull();
  });
});
