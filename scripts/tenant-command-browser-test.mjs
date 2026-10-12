// Synthetic browser transport; real PostgreSQL/native caller behavior is tested separately.
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const root = process.cwd(),
  out = process.env.HRB_BROWSER_OUTPUT || "/tmp/hrb-tenant-command-browser";
await fs.mkdir(out, { recursive: true });
const requireApp = createRequire(path.join(root, "package.json"));
const { build } = requireApp("esbuild");
const { chromium } = createRequire("/tmp/pw/package.json")("playwright");
await fs.writeFile(
  path.join(out, "trpc.tsx"),
  `
import {useState,useCallback,useEffect} from 'react';
const call=async(method,input)=>{const res=await fetch('/rpc/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input||{})});if(!res.ok)throw new Error('Synthetic transport error');return res.json();};
function mutation(method){return {useMutation(){const [isPending,setPending]=useState(false);const mutateAsync=useCallback(async(input)=>{setPending(true);try{return await call(method,input);}finally{setPending(false);}},[]);return {mutateAsync,isPending};}};}
function query(method){return {useQuery(input,opts){const [data,setData]=useState(),[isError,setError]=useState(false),[isLoading,setLoading]=useState(true);const enabled=opts?.enabled!==false;const refetch=useCallback(async()=>{if(!enabled)return;try{setData(await call(method,input));setError(false);}catch{setError(true);}finally{setLoading(false);}},[enabled]);useEffect(()=>{void refetch();},[refetch]);return {data,isLoading,isError,isFetching:false,refetch};}};}
export const trpc={tenantAdvisor:{status:query('status'),commandOptions:query('options'),commandHistory:query('history'),ask:mutation('ask'),executeCommand:mutation('execute')}};
`
);
await fs.writeFile(
  path.join(out, "empty.tsx"),
  "export default function Empty(){return null;}"
);
await build({
  stdin: {
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import Page from './client/src/pages/TenantAdvisorPage';createRoot(document.getElementById('root')).render(<MemoryRouter><Page/></MemoryRouter>);`,
    loader: "tsx",
    resolveDir: root,
    sourcefile: "tenant-command-browser-entry.tsx",
  },
  jsx: "automatic",
  bundle: true,
  outfile: path.join(out, "entry.js"),
  alias: {
    "@/lib/trpc": path.join(out, "trpc.tsx"),
    "@/components/BusinessRoomReport": path.join(out, "empty.tsx"),
    "@/components/VoiceRecorder": path.join(out, "empty.tsx"),
    "@": path.join(root, "client/src"),
    "@shared": path.join(root, "shared"),
    react: path.join(root, "node_modules/react"),
    "react-dom": path.join(root, "node_modules/react-dom"),
  },
  define: { "process.env.NODE_ENV": '"production"' },
});
let attempts = 0;
const effects = new Map();
let failedOnce = false;
const requests = [];
const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith("/rpc/")) {
      assert.equal(req.method, "POST");
      let raw = "";
      for await (const piece of req) raw += piece;
      const input = JSON.parse(raw),
        method = req.url.slice(5);
      requests.push(method);
      let result;
      if (method === "status")
        result = {
          tenant: { name: "Synthetic browser factory", active: true },
          admission: { allowed: true },
          ai: { canUseAdvisor: false },
          guidance: [],
        };
      else if (method === "options")
        result = {
          available: ["inventory.create"],
          sites: [{ id: 7, name: "Synthetic site" }],
          warehouses: [{ id: 11, name: "Synthetic warehouse" }],
        };
      else if (method === "history")
        result = [...effects.values()].map(value => value.receipt);
      else if (method === "ask") {
        assert.equal(input.message, "أضف صنف");
        assert(input.requestId);
        result = {
          status: "NEEDS_INPUT",
          response: "أكمل بيانات الصنف",
          provider: "HRB Internal",
          correlationId: null,
          command: {
            id: "inventory.create",
            values: {},
            issues: [],
            requestId: input.requestId,
          },
        };
      } else if (method === "execute") {
        attempts++;
        assert.equal(input.commandId, "inventory.create");
        assert.equal(input.consent, true);
        assert(!("tenantId" in input));
        assert.equal(input.values.quantity, "24");
        assert.equal(input.values.warehouseId, "11");
        if (!effects.has(input.requestId)) {
          effects.set(input.requestId, {
            status: "EXECUTED",
            response: "Synthetic inventory saved",
            provider: "HRB Internal",
            correlationId: input.requestId,
            receipt: {
              actionId: input.requestId,
              commandId: input.commandId,
              status: "EXECUTED",
              response: "Synthetic inventory saved",
              at: new Date().toISOString(),
              resourceId: "101",
              path: "/inventory/items",
              details: { quantity: 24 },
            },
          });
        }
        if (!failedOnce) {
          failedOnce = true;
          res.writeHead(503);
          res.end("{}");
          return;
        }
        result = effects.get(input.requestId);
        result.receipt.deduplicated = true;
      } else throw Error("Unexpected RPC");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    } else if (req.url === "/entry.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(await fs.readFile(path.join(out, "entry.js")));
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<html dir="rtl"><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/entry.js"></script></body></html>'
      );
    }
  } catch (error) {
    res.writeHead(500);
    res.end("{}");
    console.error(String(error));
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByRole("button", { name: "أضف صنف", exact: true }).click();
  await page.getByRole("button", { name: "إرسال", exact: true }).click();
  const card = page.getByTestId("command-plan");
  await card.waitFor();
  for (const [label, value] of [
    ["الاسم", "Synthetic Incense"],
    ["الرمز", "BROWSER-1"],
    ["الكمية", "24"],
    ["تكلفة الوحدة", "10"],
    ["سعر البيع", "15"],
    ["نسبة الضريبة", "15"],
  ])
    await card.getByLabel(label, { exact: true }).fill(value);
  await card.getByLabel("المستودع", { exact: true }).selectOption("11");
  await card.getByLabel("الوحدة", { exact: true }).selectOption("box");
  await card.getByRole("button", { name: "تنفيذ الآن", exact: true }).click();
  await card.getByRole("alert").waitFor();
  await card
    .getByRole("button", { name: "استعادة نتيجة الطلب نفسه", exact: true })
    .click();
  await page.getByTestId("command-receipt").first().waitFor();
  assert.equal(effects.size, 1);
  assert.equal(attempts, 2);
  assert.equal(errors.length, 0, errors.join("\n"));
  assert(
    await page
      .getByTestId("command-receipt")
      .first()
      .textContent()
      .then(text => text.includes("101"))
  );
  const result = {
    result: "PASS",
    browser: "Chromium synthetic transport",
    viewport: { width: 390, height: 844 },
    completeChatPageRendered: true,
    inlineFieldsSubmitted: true,
    receiptDisplayed: true,
    networkRetryReusedRequestId: true,
    attempts,
    sideEffects: effects.size,
    consoleErrors: errors.length,
    realTenantTested: false,
    realIPhoneTested: false,
  };
  await fs.writeFile(
    path.join(out, "result.json"),
    JSON.stringify(result, null, 2)
  );
  await page.screenshot({ path: path.join(out, "screen.png"), fullPage: true });
  console.log(JSON.stringify(result));
} finally {
  if (browser) await browser.close();
  const closed = new Promise(resolve => server.close(resolve));
  server.closeAllConnections();
  await closed;
}
