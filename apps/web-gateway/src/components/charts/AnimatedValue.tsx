"use client";

import { useCountUp } from "./use-count-up";

/** A dashboard figure that counts up once when it first appears, then simply follows the data. */
export function AnimatedValue({ value, format }: { value: number; format: (n: number) => string }) {
  return <>{format(useCountUp(value))}</>;
}
