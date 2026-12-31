# Business release candidate • 2026-12-27

Task madar-doha-x-54dd97c8 — RELEASE_CANDIDATE

- Fixed the single-character X catalog ID in provider selection, hand-off, setup lookup and save. Added the social credential contract tests to the Business suite. These tests use fixtures.
- Added an explicit, pinned Business release mode to the image script. Use a clean canonical checkout, Bash, Git, Node 24 and an authorized Google Cloud CLI. Pass the reviewed full Git commit as the argument after --publish-doha. Only the candidate is built and tested before switching traffic. If the service has another pending revision or the previous build lacks an identifiable Maps browser secret binding, inspect it before retrying.
- Local release unit tests and packaging checks passed. Regional build, deployment, public version parity and real provider login are pending. No migration is included.
