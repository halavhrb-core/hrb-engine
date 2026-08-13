# Competitive readiness — canonical isolated package

The financial system is carried on the canonical delivery branch under
`platform/financial-system`, but it remains architecturally and operationally
isolated from the HRB application runtime. No module import, database connection,
deployment target, or production integration crosses that boundary.

The package wins by verified capability, not file count:

- every passing launch gate cites immutable evidence;
- blocked work is distinct from owner or provider input;
- the launch decision fails closed;
- legal documents, secrets, runtime credentials, and customer data stay outside Git;
- external production integrations remain disabled until separately approved;
- API, worker, web, PostgreSQL migrations, images, and staging health are tested as
  one isolated stack.

The current runtime remains a staging verification surface. It proves that the
container topology, database readiness, and closed integration policy execute.
It now contains an authenticated accounting API candidate for accounts, trial
balance, general ledger, and controlled journal lifecycle commands. The surface
is locked unless an Ed25519 verification key is explicitly mounted, derives all
financial authority from verified claims plus PostgreSQL role scope, and still
does not expose invoice, receivable, payable, tax, bank, or external integration
APIs. It is not a production accounting platform.

Required evidence before the next classification:

1. PostgreSQL 15.1, 16, and 17 migration plus backup/restore pass remotely.
2. Image build and isolated staging smoke pass on the exact commit.
3. Execute the transaction, concurrency, authorization, idempotency, and API
   contract suite against the target PostgreSQL versions; local contract tests
   alone do not enable an endpoint.
4. Load targets, p95, availability, RPO, and RTO receive owner-approved numbers.
5. Production remains blocked until security, incident, restore, and operating
   approvals are independently recorded.
