import { build } from "esbuild";
import {
  cp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const shellRoot = resolve(scriptDir, "..");
const repoRoot = resolve(shellRoot, "../..");
const source = join(repoRoot, "dist", "public");
const www = join(shellRoot, "www");

await stat(join(source, "index.html"));
await rm(www, { recursive: true, force: true });
await mkdir(www, { recursive: true });
await cp(source, www, { recursive: true });

await build({
  entryPoints: [join(shellRoot, "src", "native-bridge.ts")],
  outfile: join(www, "hrb-native-bridge.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["safari16"],
  minify: true,
  sourcemap: false,
});

const indexPath = join(www, "index.html");
let html = await readFile(indexPath, "utf8");
if (!html.includes("hrb-native-bridge.js")) {
  const injection = [
    "<script>window.__HRB_NATIVE_SHELL__=true;</script>",
    '<script src="./hrb-native-bridge.js"></script>',
  ].join("\n");
  if (!html.includes("</head>")) throw new Error("HRB_INDEX_HEAD_MISSING");
  html = html.replace("</head>", `${injection}\n</head>`);
}
await writeFile(indexPath, html);
console.log("HRB_IOS_WEB_PREPARED=PASS");
