import { expect, it } from "vitest";
import { ApiError, requestError } from "./api";

it("a request that went through has no error", async () => {
  expect(await requestError(Promise.resolve({ ok: true }), "fallback")).toBeNull();
});

it("a failed request gives the server's message, never a rejection", async () => {
  expect(await requestError(Promise.reject(new ApiError("Review could not be saved", 409)), "fallback")).toBe("Review could not be saved");
});

it("a network failure gives the fallback", async () => {
  expect(await requestError(Promise.reject(new TypeError("Failed to fetch")), "Couldn't send it. Please try again.")).toBe("Couldn't send it. Please try again.");
});
