// Isolated component/media test. The signaling broker is synthetic; native DB
// authorization, replay and expiry are tested by site-live.db.test.ts.
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const root = process.cwd(),
  out = process.env.HRB_BROWSER_OUTPUT || "/tmp/hrb-site-live-browser";
await fs.mkdir(out, { recursive: true });
const requireApp = createRequire(path.join(root, "package.json"));
const { build } = requireApp("esbuild");
const { chromium } = createRequire(
  (process.env.HRB_BROWSER_RUNTIME || "/tmp/pw") + "/package.json"
)("playwright");
const relay = process.env.HRB_BROWSER_RELAY_FILE
  ? JSON.parse(await fs.readFile(process.env.HRB_BROWSER_RELAY_FILE, "utf8"))
  : [];
const shim = path.join(out, "trpc.tsx");
await fs.writeFile(
  shim,
  `
import {useState,useCallback} from "react";
function hook(method:string){return {useMutation(){
 const [data,setData]=useState<any>(),[isError,setError]=useState(false),[isPending,setPending]=useState(false);
 const mutateAsync=useCallback(async(input:unknown)=>{
  setPending(true);try{const r=await fetch("/rpc/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});if(!r.ok)throw Error("DENIED");const d=await r.json();setData(d);setError(false);return d;}catch(e){setError(true);throw e;}finally{setPending(false);}
 },[]);
 return {data,isError,isPending,mutateAsync};
}};}
export const trpc={siteLive:{status:hook("status"),signals:hook("signals"),signal:hook("signal"),stop:hook("stop")}};
`
);
await build({
  stdin: {
    contents: `
import React from "react";
import {createRoot} from "react-dom/client";
import Session from "./client/src/components/SiteLiveSession";
const p=new URLSearchParams(location.search).has("publisher");
createRoot(document.getElementById("root")!).render(<Session id="11111111-1111-4111-8111-111111111111" publisherToken={p?"a".repeat(64):undefined}/>);
`,
    resolveDir: root,
    sourcefile: "browser-entry.tsx",
    loader: "tsx",
  },
  bundle: true,
  jsx: "automatic",
  outfile: path.join(out, "entry.js"),
  alias: {
    "@/lib/trpc": shim,
    react: path.join(root, "node_modules/react"),
    "react-dom": path.join(root, "node_modules/react-dom"),
  },
  define: { "process.env.NODE_ENV": '"production"' },
});
const endMode = process.env.HRB_BROWSER_END_MODE || "revoke";
const transportMode = process.env.HRB_BROWSER_TURN_TRANSPORT || "all";
if (transportMode !== "all") {
  for (const server of relay)
    server.urls = [server.urls]
      .flat()
      .filter(url => url.endsWith("transport=" + transportMode));
  assert(
    relay.length && relay.every(server => server.urls.length),
    "Requested TURN transport missing"
  );
}
let stalled = false;
let revoked = false,
  counter = 0;
const signals = [],
  requests = [];
const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith("/rpc/")) {
      assert.equal(req.method, "POST");
      requests.push(req.url);
      let raw = "";
      for await (const b of req) raw += b;
      const input = JSON.parse(raw);
      const publisher = Boolean(input.publisherToken),
        method = req.url.slice(5);
      if (stalled) return;
      if (revoked) {
        res.writeHead(403);
        res.end("{}");
        return;
      }
      let result;
      if (method === "status")
        result = {
          status: "ACTIVE",
          source: "BROWSER_CAMERA",
          name: "Synthetic site",
          actor: publisher ? "PUBLISHER" : "VIEWER",
          allowRecording: true,
          iceServers: relay,
        };
      else if (method === "signal") {
        signals.push({
          id: ++counter,
          sender: publisher,
          kind: input.kind,
          payload: input.payload,
        });
        result = { accepted: true };
      } else if (method === "signals")
        result = signals.filter(
          s => s.sender !== publisher && s.id > input.after
        );
      else if (method === "stop") {
        revoked = true;
        result = { ended: true };
      } else throw Error("Unexpected route");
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
  } catch (e) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: String(e) }));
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
      "--disable-dev-shm-usage",
    ],
  });
  const context = await browser.newContext({ acceptDownloads: true });
  // Force TURN when credentials are supplied and retain selected-pair stats.
  await context.addInitScript(forceRelay => {
    const Base = window.RTCPeerConnection;
    window.__peers = [];
    window.RTCPeerConnection = class extends Base {
      constructor(config) {
        super({
          ...config,
          ...(forceRelay ? { iceTransportPolicy: "relay" } : {}),
        });
        window.__peers.push(this);
        this.__errors = [];
        this.addEventListener("icecandidateerror", e =>
          this.__errors.push({
            code: e.errorCode,
            text: e.errorText,
            url: e.url,
          })
        );
      }
    };
  }, Boolean(relay.length));
  const viewer = await context.newPage(),
    publisher = await context.newPage();
  await viewer.goto(origin);
  await publisher.goto(origin + "?publisher=1");
  await viewer
    .getByRole("button", { name: "بدء المشاهدة", exact: true })
    .click();
  await publisher
    .getByRole("button", { name: "السماح وبدء البث", exact: true })
    .click();
  await viewer
    .waitForFunction(
      () => {
        const v = document.querySelector("video");
        return v && v.videoWidth > 0 && v.currentTime > 1;
      },
      {},
      { timeout: 25000 }
    )
    .catch(async error => {
      for (const page of [viewer, publisher]) {
        console.error(
          JSON.stringify(
            await page.evaluate(async () => ({
              role: location.search ? "publisher" : "viewer",
              message: document.querySelector('[role="status"]')?.textContent,
              peers: await Promise.all(
                window.__peers.map(async p => ({
                  state: p.connectionState,
                  ice: p.iceConnectionState,
                  gathering: p.iceGatheringState,
                  errors: p.__errors,
                  candidates: [...(await p.getStats()).values()]
                    .filter(s => s.type.endsWith("candidate"))
                    .map(s => ({
                      type: s.type,
                      candidateType: s.candidateType,
                      protocol: s.protocol,
                      address: s.address,
                      port: s.port,
                      relayProtocol: s.relayProtocol,
                    })),
                  pairs: [...(await p.getStats()).values()]
                    .filter(s => s.type === "candidate-pair")
                    .map(s => ({
                      state: s.state,
                      nominated: s.nominated,
                      requestsSent: s.requestsSent,
                      responsesReceived: s.responsesReceived,
                    })),
                }))
              ),
            }))
          )
        );
      }
      console.error(
        JSON.stringify({
          signalKinds: signals.map(s => ({
            kind: s.kind,
            publisher: s.sender,
          })),
        })
      );
      throw error;
    });
  const video = await viewer.locator("video").evaluate(v => ({
    width: v.videoWidth,
    height: v.videoHeight,
    currentTime: v.currentTime,
  }));
  assert(video.width > 0 && video.currentTime > 1);
  await viewer
    .getByRole("button", { name: "تسجيل وحفظ على جهازي", exact: true })
    .click();
  await viewer.waitForTimeout(1200);
  const downloadPromise = viewer.waitForEvent("download");
  await viewer
    .getByRole("button", { name: "إنهاء التسجيل وحفظه على جهازي", exact: true })
    .click();
  const download = await downloadPromise;
  const downloaded = await download.path();
  assert((await fs.stat(downloaded)).size > 0);
  const relayEvidence = relay.length
    ? await viewer.evaluate(async () => {
        const report = await window.__peers[0].getStats();
        const transport = [...report.values()].find(
          s => s.type === "transport" && s.selectedCandidatePairId
        );
        const pair = report.get(transport.selectedCandidatePairId);
        return {
          local: report.get(pair.localCandidateId).candidateType,
          remote: report.get(pair.remoteCandidateId).candidateType,
        };
      })
    : null;
  if (relay.length) {
    assert.equal(relayEvidence.local, "relay");
    assert.equal(relayEvidence.remote, "relay");
  }
  if (endMode === "lease") stalled = true;
  else revoked = true;
  await publisher.waitForFunction(
    () => document.querySelector("video").srcObject === null,
    {},
    { timeout: 16000 }
  );
  await viewer.waitForFunction(
    () => document.querySelector("video").srcObject === null,
    {},
    { timeout: 16000 }
  );
  const result = {
    result: "PASS",
    relayEvidence,
    syntheticCameraFrames: video,
    recordingBytes: (await fs.stat(downloaded)).size,
    revocationStoppedBothPeers: endMode === "revoke",
    stalledAuthorizationStoppedBothPeers: endMode === "lease",
    transportMode,
    secretBearingCallsUsePost: true,
    factoryCctvTested: false,
    realIPhoneTested: false,
  };
  await fs.writeFile(
    path.join(out, "result.json"),
    JSON.stringify(result, null, 2)
  );
  console.log(JSON.stringify(result));
} finally {
  if (browser) await browser.close();
  const ended = new Promise(r => server.close(r));
  server.closeAllConnections();
  await ended;
}
