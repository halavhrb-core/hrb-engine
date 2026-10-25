import { createRequire } from "node:module";
import path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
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
      const components = new Map();
      for (const file of moduleIds) {
        const normalized = file.split("?")[0].replaceAll("\\", "/");
        const marker = "/node_modules/";
        const index = normalized.lastIndexOf(marker);
        if (index < 0) continue;
        const parts = normalized.slice(index + marker.length).split("/");
        if (!parts[0]) continue;
        const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
        const manifestPath = `${normalized.slice(0, index + marker.length)}${name}/package.json`;
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        if (manifest.name !== name || typeof manifest.version !== "string" || !manifest.version) {
          throw new Error(`CLIENT_COMPONENT_IDENTITY_INVALID:${name}`);
        }
        const key = `${name}@${manifest.version}`;
        const current = components.get(key) ?? {
          name,
          version: manifest.version,
          license: typeof manifest.license === "string" ? manifest.license : null,
          moduleCount: 0,
        };
        current.moduleCount += 1;
        components.set(key, current);
      }
      const componentRows = [...components.values()].sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`));
      const packages = [...new Set(componentRows.map(item => item.name))].sort();
      writeFileSync(path.resolve(import.meta.dirname, "dist-onboarding/client-inputs.json"), JSON.stringify(inputs, null, 2));
      writeFileSync(path.resolve(import.meta.dirname, "dist-onboarding/client-packages.json"), JSON.stringify(packages, null, 2));
      writeFileSync(path.resolve(import.meta.dirname, "dist-onboarding/client-components.json"), JSON.stringify(componentRows, null, 2));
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
