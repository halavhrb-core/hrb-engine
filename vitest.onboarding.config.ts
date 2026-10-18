import path from "node:path";
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@shared": path.resolve(import.meta.dirname, "shared") } },
  test: { environment: "node", maxWorkers: 1, minWorkers: 1, include: ["server/onboarding/**/*.test.ts"] },
});
