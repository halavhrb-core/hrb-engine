# HRB705 private daily worker

The launcher calls `n8n.sh --prepare` before registration and `--activate` after the live gates.
Both run from the same immutable release at `/opt/hrb/releases/$HRB_SHA` with HRB_ROOT set to
that path and HRB_STATE_DIR set to the same root-only transaction directory.
Use `--rollback` with the same values if any subsequent checks fail. Only services owned by this
deployment and their workflow publication states are rolled back. Forward-only schemas, encrypted
credentials and inactive imports remain in the dedicated databases. The launcher never publishes
the hourly external monitor, manipulates cameras, starts a timer or bypasses a missing approval.

The host needs Node 24 at /usr/bin/node, the release's pg dependency, Python 3, psql, curl,
systemd and local n8n 2.42.4 at /usr/local/bin/n8n. Loopback ports 15788 and 15789 belong to
the dedicated runtime and its task broker. Port 18122 belongs to the tenant worker.
Use pre-provisioned, separate PostgreSQL databases on 127.0.0.1:5432. Database hrb_autonomy
is owned by hrb_autonomy_owner. The hrb_autonomy login is a separate worker without
role memberships. Database hrb_n8n belongs to hrb_n8n, with the separate registry grants
documented in the release installer. All application roles must lack SUPERUSER, BYPASSRLS,
CREATEDB, CREATEROLE and REPLICATION. Only a dedicated empty n8n instance or the unchanged
installation managed by this script is accepted.

Provide three root-owned regular files mode 0600 under /etc/hrb. Use unquoted KEY=value lines.
Replace each placeholder locally. Do not commit these files.

* autonomy-owner.env

```
PGPASSWORD=<owner password>
```

* autonomy.env

```
HRB_LOCAL_TENANT=<non-lab tenant identifier>
HRB_LOCAL_TOKEN=<executor token>
DATABASE_URL=postgresql://hrb_autonomy:<worker password>@127.0.0.1:5432/hrb_autonomy
```

* n8n.env

```
DB_POSTGRESDB_DATABASE=hrb_n8n
DB_POSTGRESDB_USER=hrb_n8n
DB_POSTGRESDB_HOST=127.0.0.1
DB_POSTGRESDB_PORT=5432
DB_POSTGRESDB_PASSWORD=<n8n password>
N8N_ENCRYPTION_KEY=<persistent encryption key>
HRB_EXECUTOR_TOKEN=<same executor token as HRB_LOCAL_TOKEN>
HRB_OWNER_EXECUTION_N8N_TOKEN=<batch token>
HRB_DAILY_N8N_TOKEN=<daily token>
```

Use independent randomly generated 64 lowercase hex characters for each token and for
the encryption key. Database passwords are at least 20 URL-safe characters (letters,
digits, underscore, dot or hyphen). The root-only n8n-credentials.sha256 receipt binds
the imported encrypted credential rows and configuration to subsequent deployments.
Do not overwrite or rotate a managed instance through this installer.

The next Asia/Riyadh 09:00 slot must already contain the tenant's approved source rows
in hrb_local.approved. The worker inspects all 29 distinct operations per agent, 29 agents,
explicit synthetic=false, digest, reviewer, revocation and expiry after 09:02. Activation
performs local read-only calculations and never enqueues a cycle. At trigger time the executor
rechecks approval, locks the daily key, enforces the 100-day cap and admits through the
PostgreSQL operation guard. Missing or expired inputs never fall back to lab fixtures.
The regular coordinator timer must be disabled and inactive. No 5 or 30 minute timer is installed.
