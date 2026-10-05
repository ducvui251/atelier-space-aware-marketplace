import { describe, expect, it } from "vitest";
import { previewText, toLocalInput, toPayload, validateSaleForm } from "./sale-form";

const ok = { percent: "10", startsAt: "2026-10-10T08:00", endsAt: "2026-10-20T08:00" };

describe("validateSaleForm", () => {
  it("accepts a valid form", () => expect(validateSaleForm(ok)).toEqual({}));
  it("rejects 95 with the percent message", () => {
    expect(validateSaleForm({ ...ok, percent: "95" }).percent).toBe("Enter a number from 1 to 90");
  });
  it("rejects 0, empty and text", () => {
    for (const percent of ["0", "", "abc"]) expect(validateSaleForm({ ...ok, percent }).percent).toBe("Enter a number from 1 to 90");
  });
  it("accepts 1, 12.5 and 90", () => {
    for (const percent of ["1", "12.5", "90"]) expect(validateSaleForm({ ...ok, percent }).percent).toBeUndefined();
  });
  it("rejects an end that is not after the start", () => {
    expect(validateSaleForm({ ...ok, endsAt: ok.startsAt }).endsAt).toBe("End must be after start");
  });
  it("asks for both dates when missing", () => {
    const errors = validateSaleForm({ ...ok, startsAt: "", endsAt: "" });
    expect(errors.startsAt).toBe("Choose a start");
    expect(errors.endsAt).toBe("Choose an end");
  });
});

describe("previewText", () => {
  it("shows what a $1,000 artwork costs", () => expect(previewText("10")).toBe("A $1,000 artwork will cost $900"));
  it("handles a fractional percent", () => expect(previewText("12.5")).toBe("A $1,000 artwork will cost $875"));
  it("is empty for an invalid percent", () => expect(previewText("95")).toBe(""));
});

describe("toPayload / toLocalInput", () => {
  it("turns local date-time inputs into ISO timestamps for the same instant", () => {
    const payload = toPayload(ok, true);
    expect(payload).toMatchObject({ enabled: true, discountPercent: 10 });
    expect(Date.parse(payload.startsAt)).toBe(new Date("2026-10-10T08:00").getTime());
    expect(Date.parse(payload.endsAt)).toBe(new Date("2026-10-20T08:00").getTime());
  });
  it("round-trips an ISO value back to the local input", () => {
    expect(toLocalInput(toPayload(ok, true).startsAt)).toBe("2026-10-10T08:00");
  });
  it("returns an empty string for null", () => expect(toLocalInput(null)).toBe(""));
});
