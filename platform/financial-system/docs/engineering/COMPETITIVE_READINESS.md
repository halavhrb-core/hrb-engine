# Competitive readiness — isolated v2

This branch remains isolated from \`main\` and \`hrb-phase3-orchestration\`.
Those histories have no common ancestor and must not be merged as a bulk operation.

The branch wins by verified capability, not file count:

- every passing launch gate cites immutable evidence;
- blocked work is distinct from owner or provider input;
- the launch decision fails closed;
- legal documents, secrets, runtime credentials, and customer data stay outside Git;
- external production integrations remain disabled until separately approved.

The independent command-center deployment is a review surface only. It does not
replace HRB705, connect to production data, or claim that PostgreSQL recovery CI
has run while GitHub Actions remains blocked.
