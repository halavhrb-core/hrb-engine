#!/usr/bin/env node
/**
 * Provision a real tenant so business routes can actually be reached.
 *
 *   node scripts/provision-tenant.mjs \
 *     --tenant burq-ghaith \
 *     --name 'شركة برق غيث اللوجستية' \
 *     --owner owner@example.com \
 *     --approved-by 'اسم المعتمد'
 *
 * Why this script has to exist: the platform gates every business route behind
 * three tables — `tenant_memberships`, `tenant_registrations`,
 * `tenant_subscriptions` — plus `legal_data_admissions`. All four are read by
 * `resolveTenantId` and `assertLegalDataAdmission`, and NOTHING in the entire
 * repository ever wrote to them. They were empty, so every tenant-scoped route
 * answered FORBIDDEN or PRECONDITION_FAILED permanently, for every user,
 * including an admin. The gates were correct; they simply had no way to be
 * opened.
 *
 * This is deliberately an operator script and not a self-service endpoint. It
 * records who approved admission and when, because the gate it opens asserts
 * that a named human reviewed data residency, the DPA, retention, and incident
 * response. A web form that lets a tenant tick those boxes for itself would make
 * the whole gate decorative.
 *
 * Passing --require-verified-registration=false is refused: admission implies a
 * verified organisation.
 */

import pg from "pg";

const POLICY_VERSIONS = {
  privacyNotice: process.env.HRB_PRIVACY_NOTICE_VERSION ?? "PN-2026-08",
  dpa: process.env.HRB_DPA_VERSION ?? "DPA-2026-08",
  retention: process.env.HRB_RETENTION_POLICY_VERSION ?? "RET-2026-08",
  incidentResponse: process.env.HRB_INCIDENT_RESPONSE_VERSION ?? "IR-2026-08",
  isolation: process.env.HRB_ISOLATION_REVISION ?? "ISO-2026-08",
};

// Mirrors tenant_memberships_tenant_id_check and resolveTenantId, so a rejected
// value is reported here instead of surfacing later as an opaque FORBIDDEN.
const TENANT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{2,63}$/i;
const RESERVED_TENANT_IDS = new Set(["default", "1", ""]);

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

async function main() {
  const tenantId = (arg("tenant") ?? "").trim();
  const legalName = (arg("name") ?? "").trim();
  const ownerEmail = (arg("owner") ?? "").trim().toLowerCase();
  const approvedBy = (arg("approved-by") ?? "").trim();
  const plan = (arg("plan") ?? "FULL_PLATFORM").trim();
  const crHash = (arg("cr-hash") ?? "").trim() || null;
  const databaseUrl = process.env.DATABASE_URL;

  if (!tenantId || !legalName || !ownerEmail || !approvedBy) {
    console.error("usage: provision-tenant.mjs --tenant <id> --name <legal name> --owner <email> --approved-by <name>");
    console.error("       [--plan FULL_PLATFORM] [--cr-hash <hash of commercial registration>]");
    process.exit(2);
  }
  if (!databaseUrl) fail("DATABASE_URL is not set. Run this on the host that owns the database.");
  if (RESERVED_TENANT_IDS.has(tenantId.toLowerCase())) {
    fail(`tenant id '${tenantId}' is reserved and is rejected by resolveTenantId; choose a real organisation id`);
  }
  if (!TENANT_ID_PATTERN.test(tenantId)) {
    fail("tenant id must be 3-64 chars, start alphanumeric, and contain only letters, digits, '-' or '_'");
  }

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    for (const table of ["tenants", "tenant_memberships", "tenant_registrations", "tenant_subscriptions", "legal_data_admissions"]) {
      const present = await client.query(`SELECT to_regclass('public.${table}') IS NOT NULL AS present`);
      if (!present.rows[0].present) fail(`${table} is missing; apply migrations first`);
    }

    const owner = await client.query(
      "SELECT id, openid, role FROM users WHERE email IS NOT NULL AND lower(email) = $1 LIMIT 1",
      [ownerEmail],
    );
    if (owner.rows.length !== 1) {
      fail(`no user found for ${ownerEmail}. Run provision-owner-credential.mjs first.`);
    }
    const { openid: ownerOpenId } = owner.rows[0];
    // Burq Ghaith is the launch tenant for logistics. Persist this explicitly so
    // a legacy empty settings object cannot make its operating package disappear.
    const initialSettings = tenantId.toLowerCase() === "burq-ghaith"
      ? JSON.stringify({ enterprise: { enabledModules: ["logistics", "monitoring"] } })
      : JSON.stringify({});

    await client.query("BEGIN");

    await client.query(
      `INSERT INTO tenants (id, name, plan, is_active, settings)
       VALUES ($1, $2, $3, true, $4::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         name = $2,
         plan = $3,
         is_active = true,
         settings = CASE WHEN lower(EXCLUDED.id) = 'burq-ghaith' THEN EXCLUDED.settings ELSE tenants.settings END,
         updated_at = now()`,
      [tenantId, legalName, plan.toLowerCase(), initialSettings],
    );

    // UNIQUE(user_open_id) means one membership per identity: the isolation model
    // is one active tenant per user, and attachTenantMembership refuses to guess
    // when it finds more than one.
    await client.query(
      `INSERT INTO tenant_memberships (user_open_id, tenant_id, tenant_role, status)
       VALUES ($1, $2, 'owner', 'active')
       ON CONFLICT (user_open_id) DO UPDATE
         SET tenant_id = $2, tenant_role = 'owner', status = 'active', updated_at = now()`,
      [ownerOpenId, tenantId],
    );

    await client.query(
      `INSERT INTO tenant_registrations (tenant_id, legal_name, commercial_registration_hash, verification_status, verified_at, verified_by, evidence)
       VALUES ($1, $2, $3, 'VERIFIED', now(), $4, $5::jsonb)
       ON CONFLICT (tenant_id) DO UPDATE
         SET legal_name = $2, commercial_registration_hash = COALESCE($3, tenant_registrations.commercial_registration_hash),
             verification_status = 'VERIFIED', verified_at = now(), verified_by = $4, updated_at = now()`,
      [tenantId, legalName, crHash, approvedBy, JSON.stringify({ method: "operator_provisioning", approvedBy })],
    );

    await client.query(
      `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, activated_at, auto_renew)
       VALUES ($1, $2, 'ACTIVE', now(), false)
       ON CONFLICT (tenant_id) DO UPDATE
         SET plan_code = $2, status = 'ACTIVE', activated_at = now(), suspended_at = NULL, updated_at = now()`,
      [tenantId, plan],
    );

    await client.query(
      `INSERT INTO legal_data_admissions
         (tenant_id, status, isolation_revision, privacy_notice_version, dpa_version,
          retention_policy_version, incident_response_version, data_residency_reviewed,
          cross_border_processing, approved_by, approved_at, revoked_at, evidence)
       VALUES ($1, 'APPROVED', $2, $3, $4, $5, $6, true, false, $7, now(), NULL, $8::jsonb)
       ON CONFLICT (tenant_id) DO UPDATE
         SET status = 'APPROVED', isolation_revision = $2, privacy_notice_version = $3,
             dpa_version = $4, retention_policy_version = $5, incident_response_version = $6,
             data_residency_reviewed = true, approved_by = $7, approved_at = now(),
             revoked_at = NULL, updated_at = now()`,
      [
        tenantId,
        POLICY_VERSIONS.isolation,
        POLICY_VERSIONS.privacyNotice,
        POLICY_VERSIONS.dpa,
        POLICY_VERSIONS.retention,
        POLICY_VERSIONS.incidentResponse,
        approvedBy,
        JSON.stringify({ method: "operator_provisioning", approvedBy, policyVersions: POLICY_VERSIONS }),
      ],
    );

    await client.query("COMMIT");

    // Re-read through the same conditions the gate evaluates, so success here
    // means the gate really opens rather than that four inserts succeeded.
    const check = await client.query(
      `SELECT a.status AS admission, r.verification_status AS registration, s.status AS subscription,
              m.tenant_id AS membership, a.data_residency_reviewed
       FROM legal_data_admissions a
       LEFT JOIN tenant_registrations r ON r.tenant_id = a.tenant_id
       LEFT JOIN tenant_subscriptions s ON s.tenant_id = a.tenant_id
       LEFT JOIN tenant_memberships m ON m.tenant_id = a.tenant_id AND m.user_open_id = $2
       WHERE a.tenant_id = $1`,
      [tenantId, ownerOpenId],
    );
    const row = check.rows[0];
    const admitted = row
      && row.admission === "APPROVED"
      && row.registration === "VERIFIED"
      && row.subscription === "ACTIVE"
      && row.membership === tenantId
      && row.data_residency_reviewed === true;

    console.log(`tenant provisioned: ${tenantId}`);
    console.log(`  legal name   : ${legalName}`);
    console.log(`  owner        : ${ownerEmail} (${ownerOpenId})`);
    console.log(`  membership   : owner / active`);
    console.log(`  registration : ${row?.registration}`);
    console.log(`  subscription : ${row?.subscription} (${plan})`);
    console.log(`  admission    : ${row?.admission} by ${approvedBy}`);
    console.log(`  policies     : ${Object.entries(POLICY_VERSIONS).map(([k, v]) => `${k}=${v}`).join(" ")}`);
    console.log("");
    console.log(admitted ? "LEGAL DATA GATE: OPEN — tenant-scoped routes are now reachable" : "LEGAL DATA GATE: STILL CLOSED — inspect the row above");
    if (!admitted) process.exit(1);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("failed:", error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
