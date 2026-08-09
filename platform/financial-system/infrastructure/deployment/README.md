# Isolated staging deployment

This stack is for empty-data staging verification only.

Required input:

- `FINANCIAL_DB_CREDENTIAL_FILE`: absolute path to a local file containing a
  generated staging-only PostgreSQL value.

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
