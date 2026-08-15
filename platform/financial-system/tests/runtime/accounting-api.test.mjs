import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  AccountingStoreError,
  PostgresAccountingStore
} from "../../apps/api/dist/accounting.js";
import {
  AuthenticationError,
  createFinancialAuthenticator
} from "../../apps/api/dist/auth.js";
import { createFinancialApi } from "../../apps/api/dist/main.js";
import { loadRuntimeConfig } from "../../packages/runtime/dist/index.js";

const ids = Object.freeze({
  tenant: "11111111-1111-4111-8111-111111111111",
  entity: "22222222-2222-4222-8222-222222222222",
  branch: "33333333-3333-4333-8333-333333333333",
  actor: "44444444-4444-4444-8444-444444444444",
  session: "55555555-5555-4555-8555-555555555555",
  accessId: "66666666-6666-4666-8666-666666666666",
  period: "77777777-7777-4777-8777-777777777777",
  debit: "88888888-8888-4888-8888-888888888888",
  credit: "99999999-9999-4999-8999-999999999999",
  entry: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
});

const baseEnvironment = Object.freeze({
  APP_ENV: "test",
  HTTP_HOST: "127.0.0.1",
  HTTP_PORT: "3000",
  EXTERNAL_INTEGRATIONS_ENABLED: "false",
  HRB_TRUST_ZATCA: "0",
  HRB_ZATCA_MODE: "disabled",
  HRB_ENABLE_CLOUD_MODEL: "0"
});

const identity = Object.freeze({
  tenantId: ids.tenant,
  legalEntityId: ids.entity,
  branchScope: "branch",
  branchId: ids.branch,
  actorId: ids.actor,
  sessionId: ids.session,
  tokenId: ids.accessId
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

function makeStore(overrides = {}) {
  return {
    async listAccounts() { return []; },
    async trialBalance() { return []; },
    async generalLedger() { return []; },
    async createJournalDraft(context) {
      return {
        id: ids.entry,
        status: "draft",
        recordedAt: "2026-08-09T00:00:00.000Z",
        correlationId: context.correlationId,
        replayed: false
      };
    },
    async transitionJournal(context, entryId, action) {
      return {
        id: entryId,
        status: action === "submit"
          ? "submitted"
          : action === "approve"
            ? "approved"
            : action === "reject"
              ? "rejected"
              : "posted",
        correlationId: context.correlationId,
        replayed: false
      };
    },
    async close() {},
    ...overrides
  };
}

function validDraft(extra = {}) {
  return {
    periodId: ids.period,
    occurredOn: "2026-08-09",
    description: "قيد تحقق آمن",
    source: { kind: "manual", reason: "اختبار عقد API" },
    lines: [
      {
        accountId: ids.debit,
        debitMinor: "10000",
        creditMinor: "0",
        currency: "SAR"
      },
      {
        accountId: ids.credit,
        debitMinor: "0",
        creditMinor: "10000",
        currency: "SAR"
      }
    ],
    ...extra
  };
}

test("authenticated accounting routes derive scope from the verified identity", async () => {
  const calls = [];
  const store = makeStore({
    async listAccounts(context) {
      calls.push(["accounts", context]);
      return [{
        id: ids.debit,
        code: "1100",
        name: "Cash",
        kind: "asset",
        normalBalance: "debit",
        isContra: false,
        postingAllowed: true,
        active: true
      }];
    },
    async trialBalance(context, range) {
      calls.push(["trial", context, range]);
      return [];
    },
    async generalLedger(context, query) {
      calls.push(["ledger", context, query]);
      return [];
    },
    async createJournalDraft(context, command, idempotency) {
      calls.push(["create", context, command, idempotency]);
      return {
        id: ids.entry,
        status: "draft",
        recordedAt: "2026-08-09T00:00:00.000Z",
        correlationId: context.correlationId,
        replayed: false
      };
    },
    async transitionJournal(context, entryId, action, reason, idempotency) {
      calls.push(["transition", context, entryId, action, reason, idempotency]);
      return {
        id: entryId,
        status: "submitted",
        correlationId: context.correlationId,
        replayed: false
      };
    }
  });
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    authenticator: {
      configured: true,
      async authenticate() { return identity; }
    },
    accountingStore: store,
    databaseProbe: {
      async check() { return { status: "ready", serverMajor: "17" }; },
      async close() {}
    }
  });
  const url = await listen(api.server);
  try {
    const accounts = await fetch(`${url}/v1/accounting/accounts`);
    assert.equal(accounts.status, 200);
    const accountBody = await accounts.json();
    assert.equal(accountBody.data[0].code, "1100");
    assert.equal(accountBody.context.legalEntityId, ids.entity);
    assert.equal(accountBody.context.branchId, ids.branch);
    assert.equal(accountBody.context.tenantId, undefined);
    assert.equal(accountBody.context.actorId, undefined);

    assert.equal(
      (await fetch(
        `${url}/v1/accounting/reports/trial-balance?from=2026-01-01&to=2026-12-31`
      )).status,
      200
    );
    assert.equal(
      (await fetch(
        `${url}/v1/accounting/reports/general-ledger?accountId=${ids.debit}&from=2026-01-01&to=2026-12-31&limit=25`
      )).status,
      200
    );

    const createResponse = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "journal-create-0001"
      },
      body: JSON.stringify(validDraft())
    });
    assert.equal(createResponse.status, 201);
    assert.equal(createResponse.headers.get("idempotency-replayed"), "false");
    assert.equal((await createResponse.json()).status, "draft");

    const submitResponse = await fetch(
      `${url}/v1/accounting/journal-entries/${ids.entry}/submit`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "journal-submit-0001"
        },
        body: JSON.stringify({ reason: "مراجعة أولية مكتملة" })
      }
    );
    assert.equal(submitResponse.status, 200);
    assert.equal((await submitResponse.json()).status, "submitted");
  } finally {
    await api.close();
  }

  const createCall = calls.find(([name]) => name === "create");
  assert.ok(createCall);
  assert.equal(createCall[1].tenantId, ids.tenant);
  assert.equal(createCall[1].actorId, ids.actor);
  assert.equal(Object.hasOwn(createCall[2], "tenantId"), false);
});

test("idempotency digest binds the HTTP method, target resource, action, and body", async () => {
  const hashes = [];
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    authenticator: {
      configured: true,
      async authenticate() { return identity; }
    },
    accountingStore: makeStore({
      async transitionJournal(context, entryId, action, _reason, idempotency) {
        hashes.push({ action, hash: idempotency.requestHash });
        return {
          id: entryId,
          status: action === "submit" ? "submitted" : "approved",
          correlationId: context.correlationId,
          replayed: false
        };
      }
    }),
    databaseProbe: {
      async check() { return { status: "ready", serverMajor: "17" }; },
      async close() {}
    }
  });
  const url = await listen(api.server);
  try {
    for (const action of ["submit", "approve"]) {
      const response = await fetch(
        `${url}/v1/accounting/journal-entries/${ids.entry}/${action}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json; charset=utf-8",
            "idempotency-key": "same-key-different-route-0001"
          },
          body: "{}"
        }
      );
      assert.equal(response.status, 200);
    }
  } finally {
    await api.close();
  }
  assert.equal(hashes.length, 2);
  assert.notEqual(hashes[0].hash, hashes[1].hash);
});

test("accounting commands reject client scope, malformed money, and missing idempotency", async () => {
  let writes = 0;
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    authenticator: {
      configured: true,
      async authenticate() { return identity; }
    },
    accountingStore: makeStore({
      async createJournalDraft() {
        writes += 1;
        throw new Error("must not be reached");
      }
    }),
    databaseProbe: {
      async check() { return { status: "ready", serverMajor: "17" }; },
      async close() {}
    }
  });
  const url = await listen(api.server);
  try {
    const injected = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "journal-create-0002"
      },
      body: JSON.stringify(validDraft({ tenantId: ids.tenant }))
    });
    assert.equal(injected.status, 400);
    assert.equal((await injected.json()).error, "INVALID_REQUEST");

    const invalidMoney = validDraft();
    invalidMoney.lines[0].debitMinor = "1.00";
    const invalid = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "journal-create-0003"
      },
      body: JSON.stringify(invalidMoney)
    });
    assert.equal(invalid.status, 400);

    const missingKey = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(validDraft())
    });
    assert.equal(missingKey.status, 400);
    assert.equal((await missingKey.json()).error, "IDEMPOTENCY_KEY_REQUIRED");

    const missingRejectReason = await fetch(
      `${url}/v1/accounting/journal-entries/${ids.entry}/reject`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "journal-reject-0001"
        },
        body: "{}"
      }
    );
    assert.equal(missingRejectReason.status, 400);

    const wrongMediaType = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: {
        "content-type": "application/json-malformed",
        "idempotency-key": "journal-create-0004"
      },
      body: JSON.stringify(validDraft())
    });
    assert.equal(wrongMediaType.status, 415);

    const ambiguousMediaType = await fetch(`${url}/v1/accounting/journal-entries`, {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8; boundary=unexpected",
        "idempotency-key": "journal-create-0005"
      },
      body: JSON.stringify(validDraft())
    });
    assert.equal(ambiguousMediaType.status, 415);

    const duplicateRange = await fetch(
      `${url}/v1/accounting/reports/trial-balance?from=2026-01-01&from=2026-02-01&to=2026-12-31`
    );
    assert.equal(duplicateRange.status, 400);

    const excessiveRange = await fetch(
      `${url}/v1/accounting/reports/trial-balance?from=2020-01-01&to=2026-12-31`
    );
    assert.equal(excessiveRange.status, 400);

    const inclusiveDayOverflow = await fetch(
      `${url}/v1/accounting/reports/trial-balance?from=2024-01-01&to=2025-01-01`
    );
    assert.equal(inclusiveDayOverflow.status, 400);
  } finally {
    await api.close();
  }
  assert.equal(writes, 0);
});

test("accounting routes remain locked when no verification key is configured", async () => {
  const api = createFinancialApi({
    environment: { ...baseEnvironment },
    accountingStore: makeStore(),
    databaseProbe: {
      async check() { return { status: "ready", serverMajor: "17" }; },
      async close() {}
    }
  });
  const url = await listen(api.server);
  try {
    const capability = await fetch(`${url}/v1/capabilities`).then((r) => r.json());
    assert.equal(capability.authenticatedAccounting, "locked");
    assert.equal(capability.financialPosting, "prohibited");
    const response = await fetch(`${url}/v1/accounting/accounts`);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "AUTH_NOT_CONFIGURED");
  } finally {
    await api.close();
  }
});

function makeToken(privateKey, claims) {
  const header = Buffer.from(
    JSON.stringify({ alg: "EdDSA", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const data = Buffer.from(`${header}.${payload}`, "ascii");
  const signature = sign(null, data, privateKey).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

test("Ed25519 access tokens bind tenant, entity, branch, actor, audience, and lifetime", async () => {
  const directory = await mkdtemp(join(tmpdir(), "hrb-financial-auth-"));
  try {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const publicKeyPath = join(directory, "public.pem");
    await writeFile(
      publicKeyPath,
      publicKey.export({ type: "spki", format: "pem" }),
      { mode: 0o600 }
    );
    const now = 1_786_233_600;
    const config = loadRuntimeConfig({
      ...baseEnvironment,
      FINANCIAL_AUTH_PUBLIC_KEY_FILE: publicKeyPath,
      FINANCIAL_AUTH_ISSUER: "hrb-financial-auth"
    });
    const authenticator = createFinancialAuthenticator(
      config,
      { now: () => now * 1_000 }
    );
    assert.equal(authenticator.configured, true);
    const claims = {
      iss: "hrb-financial-auth",
      aud: "hrb-financial-api",
      sub: ids.actor,
      jti: ids.accessId,
      tenant_id: ids.tenant,
      legal_entity_id: ids.entity,
      branch_scope: "branch",
      branch_id: ids.branch,
      session_id: ids.session,
      iat: now - 10,
      exp: now + 120
    };
    const compactAccess = makeToken(privateKey, claims);
    const verified = await authenticator.authenticate({
      headers: { authorization: `Bearer ${compactAccess}` }
    });
    assert.deepEqual(verified, identity);

    const wrongAudience = makeToken(privateKey, {
      ...claims,
      aud: "another-service"
    });
    await assert.rejects(
      () => authenticator.authenticate({
        headers: { authorization: `Bearer ${wrongAudience}` }
      }),
      (error) => error instanceof AuthenticationError
        && error.code === "INVALID_ACCESS_TOKEN"
    );

    const overlong = makeToken(privateKey, {
      ...claims,
      exp: claims.iat + 301
    });
    await assert.rejects(
      () => authenticator.authenticate({
        headers: { authorization: `Bearer ${overlong}` }
      }),
      /INVALID_ACCESS_TOKEN/
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("PostgreSQL store parameterizes authority context and report filters", async () => {
  const calls = [];
  const client = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (text.includes("app.has_branch_scope")) {
        return { rows: [{ allowed: true }] };
      }
      if (text.includes("app.actor_has_role_scope")) {
        return { rows: [{ allowed: true }] };
      }
      if (text.includes("FROM accounts")) {
        return { rows: [] };
      }
      if (text.includes("FROM journal_lines line")) {
        return { rows: [] };
      }
      return { rows: [] };
    },
    release() {}
  };
  const pool = {
    async connect() { return client; },
    async end() {}
  };
  const store = new PostgresAccountingStore(pool);
  const context = {
    tenantId: ids.tenant,
    legalEntityId: ids.entity,
    branchId: ids.branch,
    actorId: ids.actor,
    sessionId: ids.session,
    requestId: ids.accessId,
    correlationId: ids.entry
  };
  await store.listAccounts(context);
  await store.trialBalance(context, {
    from: "2026-01-01",
    to: "2026-12-31"
  });
  await store.generalLedger(context, {
    accountId: ids.debit,
    from: "2026-01-01",
    to: "2026-12-31",
    limit: 25
  });
  const sql = calls.map((call) => call.text).join("\n");
  for (const value of [ids.tenant, ids.entity, ids.branch, ids.actor, ids.debit]) {
    assert.doesNotMatch(sql, new RegExp(value, "i"));
  }
  assert.ok(calls.some((call) => call.values.includes(ids.tenant)));
  assert.ok(calls.some((call) => call.values.includes(ids.debit)));
  assert.match(sql, /WITH opening/i);
  assert.match(sql, /entry\.occurred_on < \$5::date/i);
  assert.ok(calls.every((call) => !call.text.includes("mysql")));
});

test("PostgreSQL journal command is atomic, parameterized, and replay-safe", async () => {
  const calls = [];
  let receiptRows = [];
  const client = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (text.includes("app.has_branch_scope")) {
        return { rows: [{ allowed: true }] };
      }
      if (text.includes("app.actor_has_role_scope")) {
        return { rows: [{ allowed: true }] };
      }
      if (
        text.includes("SELECT request_hash, command_type, response_body")
        && text.includes("accounting_command_receipts")
      ) {
        return { rows: receiptRows };
      }
      return { rows: [] };
    },
    release() {}
  };
  const pool = {
    async connect() { return client; },
    async end() {}
  };
  const store = new PostgresAccountingStore(pool);
  const context = {
    tenantId: ids.tenant,
    legalEntityId: ids.entity,
    branchId: ids.branch,
    actorId: ids.actor,
    sessionId: ids.session,
    requestId: ids.accessId,
    correlationId: ids.entry
  };
  const command = validDraft();
  const idempotency = {
    key: "journal-create-atomic-0001",
    requestHash: "a".repeat(64)
  };
  const created = await store.createJournalDraft(context, command, idempotency);
  assert.equal(created.status, "draft");
  assert.equal(created.replayed, false);
  const sql = calls.map((call) => call.text).join("\n");
  assert.match(sql, /BEGIN/);
  assert.match(sql, /INSERT INTO journal_entries/);
  assert.match(sql, /INSERT INTO journal_lines/);
  assert.match(sql, /INSERT INTO audit_log/);
  assert.match(sql, /INSERT INTO accounting_command_receipts/);
  assert.match(sql, /COMMIT/);
  assert.doesNotMatch(sql, /قيد تحقق آمن|journal-create-atomic-0001/);
  assert.ok(calls.some((call) => call.values.includes("قيد تحقق آمن")));
  assert.ok(calls.some((call) => call.values.includes(idempotency.key)));

  calls.length = 0;
  receiptRows = [{
    request_hash: idempotency.requestHash,
    command_type: "journal.create",
    response_body: {
      id: ids.entry,
      status: "draft",
      recordedAt: "2026-08-09T00:00:00.000Z",
      correlationId: ids.entry,
      replayed: false
    }
  }];
  const replay = await store.createJournalDraft(context, command, idempotency);
  assert.equal(replay.id, ids.entry);
  assert.equal(replay.replayed, true);
  assert.equal(
    calls.some((call) => call.text.includes("INSERT INTO journal_entries")),
    false
  );

  receiptRows = [{
    request_hash: idempotency.requestHash,
    command_type: "journal.submit",
    response_body: {
      id: ids.entry,
      status: "submitted",
      correlationId: ids.entry,
      replayed: false
    }
  }];
  await assert.rejects(
    () => store.createJournalDraft(context, command, idempotency),
    (error) => error instanceof AccountingStoreError
      && error.code === "ACCOUNTING_IDEMPOTENCY_CONFLICT"
  );

  receiptRows = [{
    request_hash: "b".repeat(64),
    command_type: "journal.create",
    response_body: {
      id: ids.entry,
      status: "draft",
      correlationId: ids.entry,
      replayed: false
    }
  }];
  await assert.rejects(
    () => store.createJournalDraft(context, command, idempotency),
    (error) => error instanceof AccountingStoreError
      && error.code === "ACCOUNTING_IDEMPOTENCY_CONFLICT"
  );
});

test("PostgreSQL journal commands deny actors without the required role", async () => {
  const calls = [];
  const client = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (text.includes("app.has_branch_scope")) {
        return { rows: [{ allowed: true }] };
      }
      if (text.includes("app.actor_has_role_scope")) {
        return { rows: [{ allowed: false }] };
      }
      return { rows: [] };
    },
    release() {}
  };
  const store = new PostgresAccountingStore({
    async connect() { return client; },
    async end() {}
  });
  await assert.rejects(
    () => store.createJournalDraft(
      {
        tenantId: ids.tenant,
        legalEntityId: ids.entity,
        branchId: ids.branch,
        actorId: ids.actor,
        sessionId: ids.session,
        requestId: ids.accessId,
        correlationId: ids.entry
      },
      validDraft(),
      { key: "journal-create-denied-0001", requestHash: "c".repeat(64) }
    ),
    (error) => error instanceof AccountingStoreError
      && error.code === "ACCOUNTING_CONTEXT_DENIED"
      && error.statusCode === 403
  );
  const sql = calls.map((call) => call.text).join("\n");
  assert.doesNotMatch(sql, /INSERT INTO journal_entries/);
  assert.match(sql, /ROLLBACK/);

  calls.length = 0;
  await assert.rejects(
    () => store.trialBalance(
      {
        tenantId: ids.tenant,
        legalEntityId: ids.entity,
        branchId: ids.branch,
        actorId: ids.actor,
        sessionId: ids.session,
        requestId: ids.accessId,
        correlationId: ids.entry
      },
      { from: "2026-01-01", to: "2026-12-31" }
    ),
    (error) => error instanceof AccountingStoreError
      && error.code === "ACCOUNTING_CONTEXT_DENIED"
      && error.statusCode === 403
  );
  assert.equal(
    calls.some((call) => call.text.includes("FROM journal_lines line")),
    false
  );
});
