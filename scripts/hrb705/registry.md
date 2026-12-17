# HRB705 release decisions

The go-live process imports all 73 decisions as a single PostgreSQL transaction after validating the live origin and the sealed CI receipt. A version match alone grants zero approvals. The source of authority is a detached signature by the independent reviewer over 106 content-addressed evidence records. The registry imports existing evidence. It cannot create reviews, declare failed tests successful, or turn on customer permissions.

## Invocation and storage

- `bash scripts/hrb705/registry.sh --dry-run` compares the task IDs with the earlier acceptance ledger, checks the agent roster against the knowledge and coordinator registries, and reads the 33 internal service IDs from TypeScript. It performs no database operation.
- `--check` reads `HRB_RELEASE_SHA` (40 lowercase hex), `HRB_BUILD_SHA256` (production dist digest) and `HRB_CI_RECEIPT_SHA256` (hash of the exact bytes of the complete five-job CI receipt). It validates the packet, expiry and role with a read-only database transaction.
- `--apply` repeats verification and checks the live values from the parent process in `HRB_LIVE_MATCH_SHA` and `HRB_LIVE_BUILD_SHA256`. Only the parent performs the network probes. Run apply through the go-live process.
- PostgreSQL 16, Python 3.11+, OpenSSL 3 and `psql` are required. The database `hrb_n8n` has a runtime role `hrb_n8n` and a separate login `hrb_registry` with CONNECT, TEMPORARY and CREATE on that database. Neither login inherits the other. The writer has no superuser, replication, role creation, database creation or RLS bypass privileges.
- `/etc/hrb/registry.env` has mode 0600. It contains exactly five unquoted lines, one per setting. Set `PGHOST=127.0.0.1`, `PGPORT=5432`, `PGDATABASE=hrb_n8n`, `PGUSER=hrb_registry` and `PGPASSWORD` with at least 20 characters. The script never evaluates the file as shell code.
- All configuration files and ancestors must be root owned, with no symbolic links or group/other write permissions. Distribute the public Ed25519 key `/etc/hrb/acceptance/reviewer.pem` separately from the evidence. The key is reserved for the independent reviewer and the private key stays outside HRB705 and the source tree.

## Signed evidence format

The reviewer prepares UTF-8 JSON in `registry.json`. Allowed top-level keys are `format` equal to `hrb.hrb705.acceptance.v1`, `sha`, `build`, `reviewer`, `issued_at`, `expires_at` and `entries`. The reviewer and executor IDs consist of 1–128 ASCII letters, digits or characters from `_.@:-`. They must identify distinct principals. Times are integer Unix seconds. The issue time cannot be in the future. The expiry must be after the transaction time. SHA-256 fields are 64 lowercase hex digits.

Every entry has exactly `kind`, `id`, `executor` and `proofs`. A proof is the SHA-256 digest of the exact bytes of the corresponding `proofs/<digest>.json` file. The hash list is ordered.

| kind | Count | ID source | Required events per entry |
|---|---:|---|---|
| task | 11 | `TASKS` in registry.py | test_pass → review_checked → preview_pass → technical_receipt |
| agent | 29 | `config/source-bound-agents.json` | execution_pass |
| capability | 33 | `server/services/developmentServices.ts` | execution_pass |

Each proof includes exactly the following common fields, plus the applicable fields below.

- `sha`, `build`, `kind`, `id` match the release and entry.
- `event` is the event name above. `previous` is JSON null for the first event, then the preceding proof digest. `at` increases strictly within each chain and is no later than `issued_at`.
- `actor` matches the reviewer for review_checked and technical_receipt. It matches the entry executor for the other events.
- `environment` is `HRB705`, `synthetic` is false, `status` is `PASS`. The reviewer attests to `artifact_sha256`, the digest of the matching underlying test report, review, preview, receipt or execution result.
- For test_pass and execution_pass include positive integer `tests`, and integer zeros for `failed`, `skipped`, `paid_calls` and `cloud_calls`. CI-76 has exactly five tests and its test artifact must match the verified CI receipt. LEDGER-01, OFFICE-14, QA-01 and OFFICE-01 require at least 30, 25, 15 and 27 tests respectively.
- For execution_pass also include a unique nonzero UUID `execution_id`, `isolated` equal to true and `source_sha256` for the actual source used.

The reviewer signs the exact manifest bytes on their signing system.

```sh
openssl pkeyutl -sign -rawin -inkey "$REVIEWER_PRIVATE_KEY" -in registry.json -out registry.sig
```

Install `registry.json`, `registry.sig` and `proofs/` under `/etc/hrb/acceptance/`. Keep the already trusted reviewer key unchanged. The writer stores the immutable signed packet and event bytes under `hrb_release.manifests`. Each task receives decision `closed`. Each agent and capability receives decision `approved` for this internal release. A repeat of the same valid evidence inserts zero rows. Any different packet for the same SHA or an incomplete readback aborts the entire transaction.

The n8n PostgreSQL node can query the read-only view with the verified release values as bound parameters.

```sql
SELECT kind, id, decision, proof, signed_digest, recorded_at
FROM hrb_release.decisions
WHERE sha = $1 AND build = $2
ORDER BY kind, id;
```

No n8n workflow, encrypted credential or internal data-table row is edited directly. The archive stores review decisions separately from per-tenant business inputs and from public service publication.

## Local verification

Run `python3 -B scripts/hrb705/registry_test.py` as a non-root user with the PostgreSQL tools on PATH. It uses a temporary cluster on a random loopback port with SCRAM authentication and an ephemeral key. These fixtures only test policy and SQL. They have no production authorization.
