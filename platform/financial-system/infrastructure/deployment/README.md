# Isolated staging deployment

This stack is for empty-data staging verification only.

Required input:

- `FINANCIAL_DB_OWNER_CREDENTIAL_FILE`: absolute path to a generated,
  staging-only credential used only by PostgreSQL initialization and migrations.
- `FINANCIAL_DB_APP_CREDENTIAL_FILE`: absolute path to a different generated,
  staging-only credential used only by API.
- `FINANCIAL_DB_WORKER_CREDENTIAL_FILE`: absolute path to a third generated,
  staging-only credential used only by the read-only Worker readiness probe.

Optional inputs:

- `FINANCIAL_BIND_ADDRESS` defaults to loopback.
- `FINANCIAL_WEB_PORT` defaults to `18080`.
- `FINANCIAL_IMAGE_TAG` defaults to `staging`.

Start and verify:

```bash
docker compose --file infrastructure/deployment/compose.yaml up --build --detach --wait
node tools/staging-smoke.mjs "<approved-staging-base-address>"
```

Stop and remove the empty staging database:

```bash
docker compose --file infrastructure/deployment/compose.yaml down --volumes --remove-orphans
```

The compose topology does not publish PostgreSQL, API, or Worker ports. Only Web
is bound, to loopback by default. App containers run read-only, drop Linux
capabilities, use a non-root user, and receive the database value as a file-backed
secret. Production and all outbound integrations remain rejected.

`run-migrations.sh` records the SHA-256 of every applied migration. A repeated
startup skips an identical migration and fails closed if an already-applied file
changes. After migration it provisions `hrb_financial_app` as a non-owner,
non-superuser role with `NOBYPASSRLS`, read access under RLS, and only the insert
and journal-status update grants required by the isolated API. A separate
`hrb_financial_worker` role receives database connection only, with no schema,
table, sequence, or function privilege. The three credential values must be
distinct, and the migration owner credential is never mounted into API or Worker.
