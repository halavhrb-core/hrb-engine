// Use the repository's pinned React/Vite dependencies, with this app as the only entry.
import path from "node:path";
import { selectScope } from "../../shared/app-scopes.mjs";
selectScope("business", process.env, true);
const { build } = await import("vite");
const root = import.meta.dirname;
const repo = path.resolve(root, "../..");
process.chdir(repo);
await build({
  configFile: path.join(repo, "vite.config.ts"),
  root,
  build: { outDir: path.join(root, "dist"), emptyOutDir: true },
});
