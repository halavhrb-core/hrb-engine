import { test } from "node:test";
import { strict as assert } from "node:assert";
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { runMarketHeadless } from "./market-headless.mjs";

test("market monitor blocks external input, off-zone calls and credential-bearing environments", async () => {
  const original = process.env;
  try {
    process.env = { HRB_RUNTIME_ZONE: "showcase" };
    await assert.rejects(runMarketHeadless(), /ISOLATED_CONTROL_REQUIRED/);
    process.env = { HRB_RUNTIME_ZONE: "control", DATABASE_URL: "dummy" };
    await assert.rejects(runMarketHeadless(), /ISOLATED_CONTROL_REQUIRED/);
    process.env = { HRB_RUNTIME_ZONE: "control" };
    await assert.rejects(runMarketHeadless("https://example.com"), /ISOLATED_CONTROL_REQUIRED/);
  } finally { process.env = original; }
});

test("real headless Chromium with mocked HTTP transport, no external requests", async t => {
  const env = process.env;
  process.env = { PATH: env.PATH, HRB_RUNTIME_ZONE: "control", ...(env.HRB_CHROMIUM_PATH ? {HRB_CHROMIUM_PATH:env.HRB_CHROMIUM_PATH} : {}) };
  t.after(() => { process.env = env; });
  const streams = JSON.parse(fs.readFileSync(new URL("../config/market-sources.json",import.meta.url),"utf8")).streams;
  const sample = id => ({ ...streams.find(s => s.id === id), enabled: true });
  const read = fs.readFileSync;
  t.mock.method(fs, "readFileSync", (path,...args) => String(path).endsWith("/config/market-sources.json")
    ? JSON.stringify({streams:[sample("royal-orders"),sample("laws"),sample("spa"),{...sample("labor"),enabled:false},{...sample("zakat"),url:"https://invalid.example/"}]})
    : read(path,...args));
  const launch = chromium.launch.bind(chromium);
  const visited = [];
  t.mock.method(chromium, "launch", async options => {
    const browser = await launch(options);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async opts => {
      assert.equal(opts.ignoreHTTPSErrors, false);
      assert.equal(opts.javaScriptEnabled, false);
      const context = await newContext(opts);
      const register = context.route.bind(context);
      context.route = (pattern, callback) => register(pattern, route => {
        route.fetch = async ({maxRedirects}) => {
          assert.equal(maxRedirects, 0);
          const url = new URL(route.request().url());
          visited.push(url.href);
          const robots = url.pathname === "/robots.txt";
          const text = robots ? "User-agent: *\nDisallow: " + (url.host === "laws.boe.gov.sa" ? "/" : "/private") : "<rss><title>PRIVATE TEST TEXT</title></rss>";
          return { status: () => !robots && url.host === "www.spa.gov.sa" ? 302 : 200,
            headers: () => ({ "content-type": robots ? "text/plain" : "application/rss+xml" }),
            body: async () => Buffer.from(text) };
        };
        return callback(route);
      });
      return context;
    };
    return browser;
  });
  const result = await runMarketHeadless();
  assert.deepEqual(result.sources.map(s=>s.status), ["MATCHED","ROBOTS_BLOCKED","REDIRECT_BLOCKED","BLOCKED"]);
  assert.match(result.sources[0].sha256,/^[0-9a-f]{64}$/);
  assert.equal(visited.length,5);
  assert.ok(!JSON.stringify(result).includes("PRIVATE TEST TEXT"));
});
