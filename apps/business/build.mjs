// Use the repository's pinned React/Vite dependencies, with this app as the only entry.
import { build } from "vite";
import path from "node:path";
const root = import.meta.dirname;
const repo = path.resolve(root, "../..");
process.chdir(repo);
await build({
  configFile: path.join(repo, "vite.config.ts"),
  root,
  build: { outDir: path.join(root, "dist"), emptyOutDir: true },
});
