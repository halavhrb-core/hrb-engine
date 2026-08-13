#!/usr/bin/env node
/**
 * Provision or rotate the owner's first-party sign-in credential.
 *
 * Run on the server that holds the production database:
 *
 *   node scripts/provision-owner-credential.mjs --email owner@example.com
 *   node scripts/provision-owner-credential.mjs --email owner@example.com --stdin
 *   node scripts/provision-owner-credential.mjs --email owner@example.com --password '…'
 *
 * Prefer `--stdin`: it reads the password from standard input so the value never
 * appears in the shell history, in `ps` output, or in a screen recording. The
 * owner types their own password and nobody else ever handles it.
 *
 * With neither flag the script generates one and prints it once. It is never
 * written to a file or a log by this script, because a generated secret that
 * lands in a log is not a secret.
 *
 * The account is created if absent and promoted to admin, so the owner reaches
 * the platform console on first sign-in rather than a member dashboard.
 */

import { randomBytes } from "node:crypto";
import { hash, Algorithm } from "@node-rs/argon2";
import pg from "pg";

const ARGON_OPTIONS = { algorithm: Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const MIN_PASSWORD_LENGTH = 12;

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

function flag(name) {
  return process.argv.includes(`--${name}`);
}

/**
 * Read the password from standard input.
 *
 * This exists so the owner can set their own password without it ever being
 * typed into a chat, pasted into a ticket, or captured in shell history. Echo is
 * disabled when stdin is a terminal; when it is a pipe the caller has already
 * chosen how the value is delivered.
 */
async function readPasswordFromStdin() {
  const isTty = process.stdin.isTTY;
  if (isTty) {
    process.stderr.write("New owner password (not echoed): ");
    process.stdin.setRawMode(true);
  }
  let value = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    if (!isTty) {
      value += chunk;
      continue;
    }
    for (const char of chunk) {
      // Enter, or Ctrl-D on an empty buffer, ends entry.
      if (char === "\r" || char === "\n" || char === "\u0004") {
        process.stdin.setRawMode(false);
        process.stderr.write("\n");
        return value;
      }
      if (char === "\u0003") {
        // Ctrl-C must abort without provisioning anything.
        process.stdin.setRawMode(false);
        process.stderr.write("\naborted\n");
        process.exit(130);
      }
      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
        continue;
      }
      value += char;
    }
  }
  // Trailing newline from a pipe is a delimiter, not part of the password.
  return value.replace(/\r?\n$/, "");
}

/**
 * Generate a password from a reduced alphabet.
 *
 * Ambiguous glyphs are excluded because this value gets read aloud or retyped
 * from a screen at least once, and a credential that cannot be transcribed
 * reliably ends up written down somewhere less safe.
 */
function generatePassword(length = 24) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_";
  const bytes = randomBytes(length * 2);
  let out = "";
  for (let index = 0; out.length < length && index < bytes.length; index += 1) {
    // Reject bytes above the largest whole multiple of the alphabet size, so no
    // character is more likely than another.
    const limit = 256 - (256 % alphabet.length);
    if (bytes[index] >= limit) continue;
    out += alphabet[bytes[index] % alphabet.length];
  }
  return out;
}

async function main() {
  const email = (arg("email") ?? "").trim().toLowerCase();
  const tenantId = arg("tenant") ?? process.env.DEFAULT_TENANT_ID ?? "default";
  const databaseUrl = process.env.DATABASE_URL;

  if (!email || !email.includes("@")) {
    console.error("usage: provision-owner-credential.mjs --email <address> [--password <value>] [--tenant <id>]");
    process.exit(2);
  }
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set. Run this on the host that owns the database.");
    process.exit(2);
  }

  const provided = flag("stdin") ? await readPasswordFromStdin() : arg("password");
  if (provided && provided.length < MIN_PASSWORD_LENGTH) {
    console.error(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    process.exit(2);
  }
  const password = provided ?? generatePassword();
  const generated = !provided;

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    // Fail loudly if the migration has not been applied. Creating a user without
    // somewhere to store the verifier would leave an account that cannot sign in
    // and would look, from the outside, exactly like a wrong password.
    const table = await client.query(
      "SELECT to_regclass('public.user_password_credentials') IS NOT NULL AS present",
    );
    if (!table.rows[0].present) {
      console.error("user_password_credentials is missing. Apply drizzle/0010_owner_password_credential.sql first.");
      process.exit(1);
    }

    await client.query("BEGIN");

    const existing = await client.query(
      "SELECT id, openid, role FROM users WHERE email IS NOT NULL AND lower(email) = $1 LIMIT 1",
      [email],
    );

    let userId;
    let openId;
    let action;

    if (existing.rows.length === 1) {
      userId = existing.rows[0].id;
      openId = existing.rows[0].openid;
      action = existing.rows[0].role === "admin" ? "rotated" : "rotated and promoted to admin";
      await client.query("UPDATE users SET role='admin', updatedat=now() WHERE id=$1", [userId]);
    } else {
      // A distinct prefix keeps this identity from ever colliding with the
      // `ms:` namespace the Microsoft callback derives from a tenant and oid.
      openId = `pwd:${randomBytes(24).toString("base64url")}`;
      const inserted = await client.query(
        `INSERT INTO users (openid, name, email, loginmethod, role, tenant_id)
         VALUES ($1, $2, $3, 'password', 'admin', $4) RETURNING id`,
        [openId, email, email, tenantId],
      );
      userId = inserted.rows[0].id;
      action = "created as admin";
    }

    const passwordHash = await hash(password, ARGON_OPTIONS);
    await client.query(
      `INSERT INTO user_password_credentials (user_id, password_hash, password_changed_at, must_change_password)
       VALUES ($1, $2, now(), false)
       ON CONFLICT (user_id) DO UPDATE
         SET password_hash = $2, password_changed_at = now(), must_change_password = false,
             failed_attempts = 0, locked_until = NULL, updated_at = now()`,
      [userId, passwordHash],
    );

    await client.query("COMMIT");

    console.log(`owner credential ${action}`);
    console.log(`  email    : ${email}`);
    console.log(`  user_id  : ${userId}`);
    console.log(`  open_id  : ${openId}`);
    console.log(`  tenant   : ${tenantId}`);
    console.log(`  role     : admin`);
    if (generated) {
      console.log("");
      console.log(`  PASSWORD : ${password}`);
      console.log("  Shown once. Not written to any file or log by this script.");
    }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("failed:", error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
