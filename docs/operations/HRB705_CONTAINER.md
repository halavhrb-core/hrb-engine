# HRB705 Node image

The root Dockerfile continues to build the Python service. Use a clean checkout of the reviewed commit with the matching origin tracking ref. On a Linux build host run `pnpm image:hrb705` to build the Linux amd64 image `hrb705:<commit>`. The command checks the tracked canonical ref against the live remote and neither pushes nor deploys. A review branch intentionally fails production identity until its commit is canonical. Rebuild after merging. Never override the ref to force a green probe.

`pnpm build` packs the files named by config/source-governance.json plus the policy and a SHA-256 manifest under dist/hrb-private. Ship this directory at the runtime working directory, as Dockerfile.hrb705 does. Only dist/public may be served. Run `node scripts/package-hrb-sources.mjs --verify` from the runtime working directory to check integrity as the runtime user. Tests run via `pnpm test:hrb-sources`.

The 29 private agents retain their original access policy. A tenant-only agent needs verified tenant membership and PostgreSQL, and market research requires owner-approved research material. Packaging does not supply either. Deployment also needs the original encryption keys, JWT secret and a compatible PostgreSQL instance. Require /ready before routing traffic. No database or agent write operations run during packaging.
