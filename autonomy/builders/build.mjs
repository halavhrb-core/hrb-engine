import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { compileApp } from "./generate.mjs";

const [folder, description, tenant, author] = process.argv.slice(2);
if (!folder || !description || !tenant || !author)
  throw Error("Usage: node build.mjs <new-directory> <title | label:type | ...> <tenant> <author>");
const {files,receipt,receiptDigest} = compileApp(description, {tenant,author,budgetHalalas:0});
await mkdir(folder,{mode:0o700});
for (const [file,body] of Object.entries({...files,"receipt.json":JSON.stringify({receipt,receiptDigest},null,2)}))
  await writeFile(resolve(folder,file),body,{flag:"wx",mode:0o600});
console.log(JSON.stringify({build:receipt.buildDigest,receiptDigest,approval:receipt.approval}));
