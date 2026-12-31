import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const config = new URL("../config/market-sources.json", import.meta.url);
const hosts = {
  official: new Set(["www.uqn.gov.sa", "laws.boe.gov.sa", "www.spa.gov.sa", "mc.gov.sa", "www.hrsd.gov.sa", "zatca.gov.sa", "www.mewa.gov.sa", "www.mim.gov.sa", "www.tga.gov.sa", "www.stats.gov.sa", "dgp.sdaia.gov.sa", "www.saso.gov.sa"]),
  index: new Set(["api.worldbank.org"]),
  supplier: new Set(["www.binzagr.com.sa", "sary.com", "parts.toyota.com.sa"]),
};
const userAgent = "HRBPublicMonitor/1.0";
const challenge = /captcha challenge|verify you are human|access denied|just a moment\.\.\.|cf-chl-|تحقق من أنك إنسان/i;
const lastRequest = new Map();

// Conservative robots policy. Honor all disallow groups, including wildcard
// rules. Do not proceed on ambiguous responses or long crawl delays.
function permitted(text, url) {
  if (!/^\s*user-agent\s*:/im.test(text) || challenge.test(text)) return false;
  const path = decodeURIComponent(url.pathname + url.search);
  for (const line of text.split(/[\r\n]+/)) {
    const rule = /^\s*(disallow|crawl-delay)\s*:\s*(.*?)\s*$/i.exec(line.split("#")[0]);
    if (!rule || !rule[2]) continue;
    if (rule[1].toLowerCase() === "crawl-delay") {
      if (!(Number(rule[2]) <= 1)) return false;
      continue;
    }
    const prefix = decodeURIComponent(rule[2].split("*")[0].replace(/\$$/, ""));
    if (path.startsWith(prefix)) return false;
  }
  return true;
}

async function readStatic(browser, target, robots) {
  const previous = lastRequest.get(target.origin) ?? 0;
  await delay(Math.max(0, previous + 1000 - Date.now()));
  const context = await browser.newContext({
    javaScriptEnabled: false, acceptDownloads: false, serviceWorkers: "block",
    ignoreHTTPSErrors: false, userAgent,
  });
  try {
    const page = await context.newPage();
    let used = false;
    let status = "UNAVAILABLE";
    await context.route("**/*", async route => {
      const request = route.request();
      if (used || !request.isNavigationRequest() || request.method() !== "GET" || request.url() !== target.href) return route.abort();
      used = true;
      lastRequest.set(target.origin, Date.now());
      try {
        const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 12000 });
        const code = response.status();
        const type = response.headers()["content-type"]?.split(";")[0].trim().toLowerCase() ?? "";
        if (code >= 300 && code < 400) status = "REDIRECT_BLOCKED";
        else if (robots && code === 404) status = "NO_ROBOTS";
        else if (code !== 200 || response.headers()["content-disposition"]) status = "HTTP_BLOCKED";
        else if (robots ? type === "text/plain" : /^(text\/(html|plain|xml)|application\/(json|xml|rss\+xml|atom\+xml|xhtml\+xml))$/.test(type)) {
          const body = await response.body();
          if (body.length > (robots ? 512000 : 4000000)) status = "SIZE_BLOCKED";
          else {
            status = "OK";
            // Do not pass through Set-Cookie, Location or executable resources.
            return await route.fulfill({
              status: 200, body, contentType: type === "text/html" ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
              headers: { "content-security-policy": "default-src 'none'; base-uri 'none'; form-action 'none'" },
            });
          }
        }
      } catch { status = "UNAVAILABLE"; }
      await route.abort().catch(() => {});
    });
    try {
      await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 15000 });
      if (page.url() !== target.href || status !== "OK") return { status: "BLOCKED" };
      return { status, text: await page.locator("body").innerText({ timeout: 3000 }) };
    } catch { return { status: status === "OK" ? "UNAVAILABLE" : status }; }
  } finally { await context.close(); }
}

async function monitor(browser, stream, policies) {
  const { id, kind, match } = stream;
  const url = new URL(stream.url);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      !Object.hasOwn(hosts, kind) || !hosts[kind].has(url.hostname) || typeof match !== "string" || !match || match.length > 160) return { id, status: "BLOCKED" };
  if (!policies.has(url.origin)) policies.set(url.origin, await readStatic(browser, new URL("/robots.txt", url), true));
  const policy = policies.get(url.origin);
  if (policy.status !== "NO_ROBOTS" && policy.status !== "OK") return {id, status: "POLICY_UNAVAILABLE"};
  if (policy.status === "OK" && !permitted(policy.text,url)) return {id,status:"ROBOTS_BLOCKED"};
  const page = await readStatic(browser, url, false);
  if (page.status !== "OK") return { id, status: page.status };
  if (challenge.test(page.text) || !new RegExp(match, "iu").test(page.text)) return { id, status: "UNVERIFIED" };
  return { id, status: "MATCHED", sha256: createHash("sha256").update(page.text).digest("hex") };
}

export async function runMarketHeadless() {
  if (arguments.length || process.env.HRB_RUNTIME_ZONE !== "control" ||
      Object.keys(process.env).some(key => process.env[key] && /DATABASE_URL|REDIS_URL|^PG(HOST|USER|PASSWORD|DATABASE)|PASSWORD|CREDENTIAL|SECRET|TOKEN|API_KEY|PRIVATE_KEY/i.test(key))) throw new Error("ISOLATED_CONTROL_REQUIRED");
  const streams = JSON.parse(fs.readFileSync(config, "utf8")).streams.filter(s => s.enabled === true);
  if (!streams.length || streams.some(s => !/^[a-z][a-z0-9-]{0,47}$/.test(s.id))) throw new Error("NO_VALID_SOURCES");
  const browser = await chromium.launch({ headless: true, executablePath: process.env.HRB_CHROMIUM_PATH || undefined,
    env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" } });
  try {
    const sources = [], policies = new Map();
    for (const stream of streams) {
      try { sources.push(await monitor(browser, stream, policies)); }
      catch { sources.push({ id: stream.id, status: "UNAVAILABLE" }); }
    }
    return { agent: "market-research", sources };
  } finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 2) throw new Error();
    const result = await runMarketHeadless();
    console.log(JSON.stringify(result));
    if (result.sources.some(source => source.status !== "MATCHED")) process.exitCode = 1;
  } catch { console.log(JSON.stringify({ agent: "market-research", status: "BLOCKED" })); process.exitCode = 1; }
}
