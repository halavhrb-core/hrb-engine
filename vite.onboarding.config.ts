import { createRequire } from "node:module";
import path from "node:path";
import { writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const require = createRequire(import.meta.url);
export default defineConfig({
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: false,
  plugins: [react(), tailwindcss(), {
    name: "onboarding-source-inventory",
    generateBundle(_options, bundle) {
      const moduleIds = [...new Set(Object.values(bundle).flatMap(item => item.type === "chunk" ? Object.keys(item.modules) : []))];
      const inputs = moduleIds
        .filter(file => !file.includes("node_modules") && !file.startsWith("\u0000"))
        .map(file => path.relative(import.meta.dirname, file.split("?")[0])).sort();
      const packages = [...new Set(moduleIds.flatMap(file => {
        const normalized = file.split("?")[0].replaceAll("\\", "/");
        const marker = "/node_modules/";
        const index = normalized.lastIndexOf(marker);
        if (index < 0) return [];
        const parts = normalized.slice(index + marker.length).split("/");
        if (!parts[0]) return [];
        return [parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0]];
      }))].filter(Boolean).sort();
      writeFileSync(path.resolve(import.meta.dirname, "dist-onboarding/client-inputs.json"), JSON.stringify(inputs, null, 2));
      writeFileSync(path.resolve(import.meta.dirname, "dist-onboarding/client-packages.json"), JSON.stringify(packages, null, 2));
    },
  }],
  resolve: { alias: [
    { find: "@/lib/trpc", replacement: path.resolve(import.meta.dirname, "client/src/onboarding/trpc.ts") },
    { find: "@", replacement: path.resolve(import.meta.dirname, "client/src") },
    { find: "@shared", replacement: path.resolve(import.meta.dirname, "shared") },
    { find: "jsqr", replacement: require.resolve("jsqr") },
  ] },
  build: { outDir: path.resolve(import.meta.dirname, "dist-onboarding/public"), emptyOutDir: true, rollupOptions: { input: path.resolve(import.meta.dirname, "client/onboarding.html") } },
});
