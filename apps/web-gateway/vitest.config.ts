import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Lets tests import source files that use the "@/..." path alias from tsconfig.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { maxWorkers: 2 },
});
