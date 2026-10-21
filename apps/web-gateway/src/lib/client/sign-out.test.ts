import { expect, it, vi } from "vitest";
import { signOut } from "./sign-out";

it("goes to /login once the sign-out request is done", async () => {
  const navigate = vi.fn();
  await signOut(() => Promise.resolve({ ok: true }), navigate);
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith("/login");
});

it("still goes to /login, and resolves, when the sign-out request fails", async () => {
  const navigate = vi.fn();
  await expect(signOut(() => Promise.reject(new Error("network down")), navigate)).resolves.toBeUndefined();
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith("/login");
});
