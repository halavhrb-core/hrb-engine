// Full existing page + real local image/camera decoder. RPC transport is synthetic;
// PostgreSQL replay/permissions are verified separately by site-live-idempotency.db.test.ts.
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const root = process.cwd(),
  out = process.env.HRB_BROWSER_OUTPUT || "/tmp/hrb-site-qr-browser";
await fs.mkdir(out, { recursive: true });
const requireApp = createRequire(path.join(root, "package.json"));
const { build } = requireApp("esbuild"),
  QRCode = requireApp("qrcode");
const { chromium } = createRequire("/tmp/pw/package.json")("playwright");
const id = "11111111-1111-4111-8111-111111111111",
  token = "a".repeat(64);
const valid = `https://hrb.it.com/monitoring/connect?id=${id}#invite=${token}`;
const vendor =
  "https://www.hik-connect.com/share?code=synthetic-provider-token-not-production";
for (const [name, text] of [
  ["valid", valid],
  ["vendor", vendor],
])
  await fs.writeFile(
    path.join(out, name + ".png"),
    await QRCode.toBuffer(text, { width: 650, margin: 4 })
  );
const code = QRCode.create(valid),
  width = 640,
  height = 480,
  scale = Math.floor(400 / (code.modules.size + 8));
const y = Buffer.alloc(width * height, 235),
  uv = Buffer.alloc((width * height) / 2, 128);
const left = Math.floor((width - code.modules.size * scale) / 2),
  top = Math.floor((height - code.modules.size * scale) / 2);
for (let row = 0; row < code.modules.size; row++)
  for (let col = 0; col < code.modules.size; col++)
    if (code.modules.get(row, col))
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++)
          y[(top + row * scale + dy) * width + left + col * scale + dx] = 16;
await fs.writeFile(
  path.join(out, "camera.y4m"),
  Buffer.concat([
    Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`),
    ...Array.from({ length: 30 }, () =>
      Buffer.concat([Buffer.from("FRAME\n"), y, uv])
    ),
  ])
);
await fs.writeFile(
  path.join(out, "trpc.tsx"),
  `
import {useState,useEffect,useCallback} from 'react';
const call=async(method,input)=>{const res=await fetch('/rpc/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input||{})});if(!res.ok)throw Error('Synthetic lost reply');return res.json();};
function mutation(method){return {useMutation(options){const [data,setData]=useState(),[isError,setError]=useState(false),[isPending,setPending]=useState(false);const mutateAsync=useCallback(async(input)=>{setPending(true);try{const d=await call(method,input);setData(d);setError(false);options?.onSuccess?.(d);return d;}catch(e){setError(true);options?.onError?.(e);throw e;}finally{setPending(false);}},[]);return {data,isError,isPending,mutateAsync,mutate:(v)=>void mutateAsync(v).catch(()=>{})};}};}
function query(method){return {useQuery(input,opts){const [data,setData]=useState(),[isError,setError]=useState(false);const enabled=opts?.enabled!==false;const refetch=useCallback(async()=>{if(!enabled)return;try{setData(await call(method,input));}catch{setError(true);}},[enabled]);useEffect(()=>{void refetch();},[refetch]);return {data,isError,refetch};}};}
export const trpc={siteOperations:{listSites:query('sites')},siteLive:{capabilities:query('caps'),list:query('list'),preview:mutation('preview'),create:mutation('create'),claim:mutation('claim'),revoke:mutation('revoke'),status:mutation('status'),signals:mutation('signals'),signal:mutation('signal'),stop:mutation('stop')}};
`
);
await build({
  stdin: {
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import Page from './client/src/pages/monitoring/SiteLiveLink';createRoot(document.getElementById('root')).render(<MemoryRouter><Page/></MemoryRouter>);`,
    loader: "tsx",
    resolveDir: root,
    sourcefile: "qr-entry.tsx",
  },
  jsx: "automatic",
  bundle: true,
  outfile: path.join(out, "entry.js"),
  alias: {
    "@/lib/trpc": path.join(out, "trpc.tsx"),
    "@": path.join(root, "client/src"),
    "@shared": path.join(root, "shared"),
    react: path.join(root, "node_modules/react"),
    "react-dom": path.join(root, "node_modules/react-dom"),
  },
  define: { "process.env.NODE_ENV": '"production"' },
});
let failed = false,
  attempts = 0;
const effects = new Map(),
  requests = [];
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/rpc/")) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({ url: req.url, raw });
    const input = JSON.parse(raw);
    let result = {};
    switch (req.url.slice(5)) {
      case "sites":
        result = [{ id: 7, name: "Synthetic factory" }];
        break;
      case "caps":
        result = {
          sources: [],
          relayConfigured: true,
          assessment: { recommendation: "Synthetic" },
        };
        break;
      case "list":
        result = [];
        break;
      case "signals":
        result = [];
        break;
      case "status":
        result = { status: "INVITED", iceServers: [], name: "Synthetic" };
        break;
      case "create": {
        attempts++;
        assert(input.requestId);
        const old = effects.get(input.requestId);
        const value = old || { id, token, expiresInMinutes: 15 };
        effects.set(input.requestId, value);
        if (!failed) {
          failed = true;
          res.writeHead(503);
          res.end("{}");
          return;
        }
        result = { ...value, deduplicated: Boolean(old) };
        break;
      }
      default:
        throw Error("Unexpected synthetic RPC");
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(result));
  } else if (req.url === "/entry.js") {
    res.setHeader("content-type", "text/javascript");
    res.end(await fs.readFile(path.join(out, "entry.js")));
  } else {
    res.setHeader("content-type", "text/html");
    res.end(
      '<html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/entry.js"></script></body></html>'
    );
  }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-video-capture=" + path.join(out, "camera.y4m"),
      "--disable-dev-shm-usage",
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const external = [];
  page.on("request", req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(origin))
      external.push(req.url());
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "BarcodeDetector", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto(origin);
  await page
    .getByLabel("قراءة QR من صورة", { exact: true })
    .setInputFiles(path.join(out, "vendor.png"));
  await page
    .getByText("رابط تابع لنطاق Hik-Connect؛ ليس دعوة HRB", { exact: true })
    .waitFor();
  assert(!requests.some(r => r.raw.includes("synthetic-provider-token")));
  assert.equal(external.length, 0);
  assert.equal(effects.size, 0);
  await page
    .getByLabel("قراءة QR من صورة", { exact: true })
    .setInputFiles(path.join(out, "valid.png"));
  await page
    .getByRole("link", { name: "مراجعة دعوة HRB", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("link", { name: "مراجعة دعوة HRB", exact: true })
      .getAttribute("href"),
    `/monitoring/connect?id=${id}#invite=${token}`
  );
  assert.equal(effects.size, 0);
  await page.getByRole("button", { name: "مسح النتيجة", exact: true }).click();
  await page
    .getByRole("button", { name: "مسح بكاميرا الجوال", exact: true })
    .click();
  await page
    .getByRole("link", { name: "مراجعة دعوة HRB", exact: true })
    .waitFor({ timeout: 20000 });
  assert.equal(
    await page
      .locator("video")
      .first()
      .evaluate(v => v.srcObject === null),
    true
  );
  await page.getByLabel("الموقع", { exact: true }).selectOption("7");
  await page
    .getByRole("button", { name: "إنشاء دعوة وQR", exact: true })
    .click();
  await page.getByText("Synthetic lost reply", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "إنشاء دعوة وQR", exact: true })
    .click();
  await page.getByRole("img", { name: "QR لدعوة HRB لبث الموقع" }).waitFor();
  assert.equal(effects.size, 1);
  assert.equal(attempts, 2);
  assert.equal(external.length, 0);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(out, "page.png"), fullPage: true });
  const result = {
    result: "PASS",
    viewport: { width: 390, height: 844 },
    page: "Existing SiteLiveLink route",
    imageDecode: "Actual generated QR pixels",
    cameraDecode: "Actual synthetic Y4M media with BarcodeDetector absent",
    cameraStoppedAfterScan: true,
    vendorPayloadSent: false,
    autoExternalNavigation: false,
    creationAttempts: attempts,
    createdInvitations: effects.size,
    sharedQrRendered: true,
    consoleErrors: errors.length,
    realVendorQrUsed: false,
    realIPhoneTested: false,
    realFactoryCameraConnected: false,
  };
  await fs.writeFile(
    path.join(out, "result.json"),
    JSON.stringify(result, null, 2)
  );
  console.log(JSON.stringify(result));
} finally {
  if (browser) await browser.close();
  const done = new Promise(r => server.close(r));
  server.closeAllConnections();
  await done;
}
