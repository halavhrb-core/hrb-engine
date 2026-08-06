# HRB Saudi compliance baseline

Status: mandatory control baseline for the canonical HRB platform.

## Permanent control name

**Arabic:** بوابة القبول النظامي للبيانات الحقيقية  
**English:** Legal Data Admission Gate (LDAG)

The gate prevents **unlawful or unauthorized processing of personal data** (`المعالجة غير المشروعة أو غير النظامية للبيانات الشخصية`) before an organization, entitlement, privacy, security, residency, and tenant-isolation review is complete.

The gate is fail-closed. A screen, API, workflow, agent, or database table existing does not mean real data is admitted.

## Minimum admission conditions

Real data remains `LOCKED` until all conditions are evidenced for the tenant:

1. Official organization registration and verified account owner.
2. One active server-side tenant membership per user.
3. Active trial or paid subscription entitlement.
4. Tenant-scoped queries and cross-tenant denial tests for every enabled service.
5. Published privacy notice and defined lawful basis/purpose for each data category.
6. Data Processing Agreement and processor due diligence where an external processor is used.
7. Retention, deletion, access, correction, and export procedures.
8. Incident response and personal-data-breach notification procedure.
9. Data-residency and cross-border-transfer review before external AI, maps, voice, storage, or analytics processing.
10. Purpose-specific, versioned, revocable user consent when consent is the applicable legal basis.

## Owner approval versus user consent

The platform owner may approve building or activating a capability. That approval does **not** replace the consent of the person whose voice, precise location, or personal data is processed.

HRB therefore stores consent once per user, purpose, and policy version. The user can revoke it. A new material purpose or policy version requires renewed consent. Consent must not be required for an unrelated service.

## Real-data classes

Treat names, identity numbers, contact details, licence numbers, images, recordings, shipment recipients, employee records, and similar identifiable records as personal data. Treat precise location as sensitive personal data. Voice recordings may contain personal data and may also be biometric when used to identify a person.

## External processing

OpenAI, DeepSeek, Google Maps web services, transcription providers, analytics, and external storage are processors or recipients only after:

- the minimum necessary fields are identified;
- sensitive fields are blocked or pseudonymized;
- the processor contract and location are reviewed;
- cross-border safeguards and transfer risk are documented where applicable;
- tenant/user/purpose/audit evidence is retained.

## Subscription and trial

The default pilot policy is a configurable 90-day full-platform trial after official onboarding. There is no automatic charge. Before any paid commitment, HRB must show provider identity, service characteristics, total price, payment and performance terms, trial end, and cancellation/continuation rules. At expiry, real-data operations fail closed unless an active entitlement exists.

## Excluded from the current pilot

Production ZATCA and banking connections remain outside the pilot until a separate owner approval, tenant readiness, credentials, contracts, security review, and end-to-end testing are complete.

## Official sources

- Saudi Personal Data Protection Law: https://laws.boe.gov.sa/BoeLaws/Laws/LawDetails/b7cfae89-828e-4994-b167-adaa00e37188/1
- SDAIA Personal Data Protection knowledge center: https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter
- SDAIA privacy policy guidance: https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/ElaborationandDevelopingPrivacyPolicyGuideline
- SDAIA cross-border transfer regulation: https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/RegulationonPersonalDataTransferOutsidetheKingdom
- SDAIA breach notification service: https://dgp.sdaia.gov.sa/wps/portal/pdp/services/personaldatabreachnotification
- Ministry of Commerce e-commerce law page: https://mc.gov.sa/ar/ECC/pages/default.aspx
- NCA Essential Cybersecurity Controls ECC 2-2024: https://nca.gov.sa/ar/regulatory-documents/controls-list/ecc/
- NCA Cloud Cybersecurity Controls CCC-2:2024: https://nca.gov.sa/ar/regulatory-documents/controls-list/ccc/

This document is an engineering compliance baseline and does not replace review by the organization’s designated privacy/legal officer.
