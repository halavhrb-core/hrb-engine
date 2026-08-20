import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";

const outputDir = "dist/smart-edge";
await mkdir(outputDir, { recursive: true });

// Keep pg external: the agent must use the platform-supported PostgreSQL driver
// installed alongside it, rather than silently substituting a different driver.
await build({
  entryPoints: ["server/smartEdge/agent.ts"],
  outfile: `${outputDir}/hrb-smart-edge.mjs`,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  packages: "external",
  banner: { js: "#!/usr/bin/env node" },
});

await writeFile(`${outputDir}/package.json`, JSON.stringify({
  name: "@hrb/smart-edge",
  private: true,
  type: "module",
  engines: { node: ">=20" },
  dependencies: { pg: "^8.13.1" },
}, null, 2) + "\n", { mode: 0o644 });
