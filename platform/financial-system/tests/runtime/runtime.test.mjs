import assert from "node:assert/strict";
import test from "node:test";
import { createFinancialApi } from "../../apps/api/dist/main.js";
import { createFinancialWeb } from "../../apps/web/dist/main.js";
import { workerCapabilities } from "../../apps/worker/dist/main.js";
import { loadRuntimeConfig } from "../../packages/runtime/dist/index.js";

const baseEnvironment = Object.freeze({
  APP_ENV: "test",
  HTTP_HOST: "127.0.0.1",
  HTTP_PORT: "3000",
  WEB_HTTP_PORT: "8080",
  WORKER_HTTP_PORT: "3001",
  EXTERNAL_INTEGRATIONS_ENABLED: "false",
  HRB_TRUST_ZATCA: "0",
  HRB_ZATCA_MODE: "disabled",
  HRB_ENABLE_CLOUD_MODEL: "0"
});

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return ["http:", `//127.0.0.1:${address.port}`].join("");
}

test("runtime configuration rejects production and every external activation", () => {
  assert.throws(
    () => loadRuntimeConfig({ ...baseEnvironment, APP_ENV: "production" }),
    /PRODUCTION_RUNTIME_NOT_APPROVED/
  );
  assert.throws(
    () => loadRuntimeConfig({ ...baseEnvironment, EXTERNAL_INTEGRATIONS_ENABLED: "true" }),
    /MUST_REMAIN_DISABLED/
  );
  assert.throws(
    () => loadRuntimeConfig({ ...baseEnvironment, HRB_ZATCA_MODE: "production" }),
    /MUST_REMAIN_DISABLED/
  );
  assert.throws(
    () => loadRuntimeConfig({ ...baseEnvironment, DATABASE_URL: "mysql://localhost/hrb" }),
    /POSTGRESQL_DATABASE_URL_REQUIRED/
  );
  assert.throws(
    () => loadRuntimeConfig({ ...baseEnvironment, DATABASE_HOST: "postgres" }),
    /INCOMPLETE_DATABASE_CONFIGURATION/
  );
});

test("API exposes live, readiness, and capability endpoints without enabling integrations", async () => {
  let closed = false;
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    databaseProbe: {
      async check() { return { status: "ready", serverMajor: "17" }; },
      async close() { closed = true; }
    }
  });
  const url = await listen(api.server);
  try {
    const health = await fetch(`${url}/health`).then((response) => response.json());
    assert.equal(health.status, "ok");
    assert.equal(health.mode, "isolated");
    assert.equal(health.externalIntegrationsEnabled, false);

    const readinessResponse = await fetch(`${url}/ready`);
    assert.equal(readinessResponse.status, 200);
    const readiness = await readinessResponse.json();
    assert.equal(readiness.status, "ready");
    assert.equal(readiness.checks.database, "ready");

    const capabilities = await fetch(`${url}/v1/capabilities`).then((response) => response.json());
    assert.equal(capabilities.outboundIntegrations, "disabled");
    assert.ok(capabilities.modules.includes("accounting"));

    const method = await fetch(`${url}/health`, { method: "POST" });
    assert.equal(method.status, 405);
  } finally {
    await api.close();
  }
  assert.equal(closed, true);
});

test("API readiness fails closed when PostgreSQL is unavailable", async () => {
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    databaseProbe: {
      async check() { return { status: "unavailable" }; },
      async close() {}
    }
  });
  const url = await listen(api.server);
  try {
    const response = await fetch(`${url}/ready`);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).status, "not_ready");
  } finally {
    await api.close();
  }
});

test("web serves an Arabic status surface and proxies only approved read endpoints", async () => {
  const web = createFinancialWeb({
    environment: {
      ...baseEnvironment,
      FINANCIAL_API_BASE_URL: ["http:", "//api.internal:3000"].join("")
    },
    fetchImplementation: async (url) => new Response(JSON.stringify({
      status: "ready",
      checks: { database: "ready" },
      upstream: String(url)
    }), { status: 200, headers: { "content-type": "application/json" } })
  });
  const url = await listen(web.server);
  try {
    const page = await fetch(url).then((response) => response.text());
    assert.match(page, /النظام المالي HRB/);
    assert.match(page, /التكاملات الخارجية/);
    const readiness = await fetch(`${url}/api/ready`);
    assert.equal(readiness.status, 200);
    assert.match(await readiness.text(), /api\.internal/);
    assert.equal((await fetch(`${url}/api/unknown`)).status, 404);
  } finally {
    await web.close();
  }
});

test("worker is operationally limited to database health and cannot post", () => {
  assert.equal(workerCapabilities.databaseWatchdog, "enabled");
  assert.equal(workerCapabilities.outboundIntegrations, "disabled");
  assert.equal(workerCapabilities.financialPosting, "prohibited");
});
