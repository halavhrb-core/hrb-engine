import path from "node:path";
const engine = process.argv[2] === "--engine";
if (process.argv.length !== (engine ? 3 : 2)) throw new Error("Unexpected Business build target");
if (process.env.VITE_HRB_APP_SCOPE !== "business") throw new Error("Expected VITE_HRB_APP_SCOPE=business");
const root = import.meta.dirname;
const repo = path.resolve(root, "../..");
process.chdir(repo);
const { build } = await import("vite");
await build({
  configFile: path.join(repo, "vite.config.ts"),
  root,
  build: { outDir: engine ? path.join(repo, "dist/public") : path.join(root, "dist"), emptyOutDir: true },
});
