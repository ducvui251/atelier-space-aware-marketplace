import { expect, it, vi } from "vitest";
import { cartBeforeCheckout } from "./buy-now";

it("adds the work and says go once the cart has it", async () => {
  const add = vi.fn().mockResolvedValue({ success: true });
  expect(await cartBeforeCheckout(false, add)).toBeNull();
  expect(add).toHaveBeenCalledTimes(1);
});

it("does not add a work that is already in the cart, and still goes to checkout", async () => {
  const add = vi.fn();
  expect(await cartBeforeCheckout(true, add)).toBeNull();
  expect(add).not.toHaveBeenCalled();
});

it("gives the reason instead of going when the cart refuses the work (reserved, sold, offline)", async () => {
  const add = vi.fn().mockResolvedValue({ error: "This artwork is reserved right now." });
  expect(await cartBeforeCheckout(false, add)).toBe("This artwork is reserved right now.");
});

it("waits for the add to finish before saying go, so the cart is never empty at checkout", async () => {
  let finished = false;
  const add = () => new Promise<{ success: true }>((resolve) => setTimeout(() => { finished = true; resolve({ success: true }); }, 20));
  await cartBeforeCheckout(false, add);
  expect(finished).toBe(true);
});
