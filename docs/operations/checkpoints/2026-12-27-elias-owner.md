# Owner coordinator and negotiation channel

Task elias-owner-20261227 is a release candidate for the Business platform.
It follows the tenant agent release. It leaves the tenant advisor and
underlying role grants unchanged.

The existing private coordinator is displayed as Elias. The name is an
alias, never an authentication credential. Decisions on behalf of the owner
are reserved for the human account holder. Expert routing remains local,
with the original registry, evidence checks and tenant boundaries.

The n8n owner manager is published separately. The link in the console
is an authenticated handoff, independent of the general chat proxy.
Only an authenticated platform owner can receive it from the status route.
The release operator can supply HRB_OWNER_ELIAS_URL as a validated n8n
project agent page URL. The optional variable is passed only to the
no-traffic revision. Never put workspace URLs in public build arguments.

52 focused Node 24 tests passed locally, including existing tenant routing
and release tests. 17 direct owner routing cases also passed. Full UI
build, server test suite, deployment and signed-in verification are pending.
Confirm a non-owner does not receive the link before closing this task.
