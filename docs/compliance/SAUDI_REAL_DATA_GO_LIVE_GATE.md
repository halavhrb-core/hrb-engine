# Saudi Real-Data Go-Live Gate

Status: ENFORCED_BASELINE
Control name: Legal Data Admission Gate
Arabic name: بوابة القبول النظامي للبيانات الحقيقية
Default state: LOCKED

## Risk terminology

The umbrella risk is Regulatory Non-Compliance. The specific prohibited condition is Premature or Unauthorized Processing of Production Personal Data. In release management it is classified as a P0 Regulatory Release Blocker and a Privacy/Compliance Release Escape when it reaches a live environment.

Remediation may stop continuing exposure, but it does not erase an earlier incident, unlawful processing, contractual breach, or reporting obligation. Historical evidence must be preserved and assessed.

## Permanent release invariant

No service may process production personal, employment, customer, driver, location, voice, document, contract, invoice, or shipment data until all applicable gates are satisfied:

- Official organization registration exists.
- Organization verification is VERIFIED.
- The authenticated user has one active server-side tenant membership.
- Trial or subscription entitlement is active.
- Tenant isolation revision is verified through negative cross-tenant tests.
- Privacy notice version is recorded.
- Data Processing Agreement version is recorded where applicable.
- Retention and secure-deletion policy is recorded.
- Incident-response and breach-notification procedure is recorded.
- Data residency and external/cross-border processing have been reviewed.
- Legal Data Admission status is APPROVED.
- Optional external purposes have valid per-user, per-purpose, versioned consent where consent is the chosen lawful basis.

Failure, missing database state, missing schema, expired entitlement, revoked consent, or ambiguous membership must close the operation.

## Consent model

Platform-owner authorization permits implementation and administrative activation; it is not the affected person's consent.

Consent records are:

- specific to a purpose;
- associated with the authenticated user and tenant;
- associated with a published policy version;
- recorded with time and source;
- withdrawable;
- invalidated when policy scope materially changes.

The implemented purposes are external AI processing, voice recording, external voice transcription, and precise location. The user is not required to approve every request after granting the current purpose/version, but may revoke it. A recording involving another participant requires appropriate notice and consent or another documented lawful basis for every affected participant.

## Google Maps and location

Displaying a base map does not automatically request the user's device location. Precise device location, continuous tracking, geofencing tied to a person, route history, or sharing with a third party requires a declared operational purpose, least privilege, retention limits, access logs, and the applicable consent or lawful basis.

Browser and server Google Maps keys must be separate. Browser keys must be restricted to approved HRB origins and approved APIs. Server keys must be restricted to HRB705 egress and approved APIs. Quotas, budgets, alerts, and usage monitoring are mandatory.

## Subscription and trial

The default pilot policy is a 90-day full-platform trial after official registration and verification. It does not auto-renew or auto-charge. After expiry, real-data processing is suspended until an explicit paid subscription or approved extension is active. Prices, scope, duration, cancellation, and payment terms must be disclosed before contracting.

## Evidence required for APPROVED

- organization and administrator verification evidence;
- access and role matrix;
- cross-tenant test report;
- privacy/DPA/retention/incident/data-residency versions;
- processor and subprocessor register;
- external transfer assessment where applicable;
- backup/restore and deletion tests;
- vulnerability and secret scan;
- deployment SHA parity;
- production health and rollback evidence;
- consent and revocation test evidence;
- map key restriction evidence;
- voice/storage/transcription E2E evidence;
- connector read-only and reconciliation evidence.

## Exclusions for first customer

Production ZATCA and banking integrations remain disabled until separate approval, credentials, legal/contractual review, and their own E2E gates are complete.

## Authoritative Saudi references to review before final legal approval

- Personal Data Protection Law and its Executive Regulations.
- SDAIA National Data Governance Platform guidance and controller obligations.
- National Cybersecurity Authority Essential Cybersecurity Controls, Cloud Cybersecurity Controls, and Data Cybersecurity Controls.
- E-Commerce Law and its Implementing Regulations.

This document is an engineering and compliance control baseline. Final legal interpretation and regulator-facing decisions require qualified Saudi legal and privacy review.
