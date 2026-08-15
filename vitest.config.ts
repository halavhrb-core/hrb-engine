import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    /*
      Client and shared tests were written and never run.

      The include list covered only `server/**`, so two guard suites sat in the
      repository with no way to fail: enterpriseNavigation.test.ts, which checks
      that navigation is filtered by tenant module and permission, and
      enterprise-modules.test.ts, which checks the module-code contract that both
      the sidebar and every RouteGuard depend on. A green test run therefore said
      nothing about the navigation layer, and a regression there would have
      shipped unnoticed — the same blind spot that let 70 built pages sit
      unreachable.

      Both suites are pure logic over plain data, so they need no DOM and run
      under the existing node environment.
    */
    include: [
      "server/**/*.test.ts",
      "server/**/*.spec.ts",
      "shared/**/*.test.ts",
      "client/**/*.test.ts",
    ],
  },
});
