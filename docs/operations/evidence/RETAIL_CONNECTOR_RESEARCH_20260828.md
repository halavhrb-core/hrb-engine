# Retail connector research — 2026-08-28

## Scope and decision

The customer named an accounting product called **المحاسب الشامل**, POS, cameras, sensors and related operational sources. Public web discovery identifies more than one product using a similar name. The public marketing pages advertise accounting, invoicing, inventory, POS and electronic invoicing; neither public page exposed an authenticated API reference, webhook contract, callback signature, rate limit, supported event schema or supported deployment version. Therefore HRB must not claim that a Shamel connection exists or activate an adapter based on product name alone.

| Source | Confirmed publicly | Not confirmed publicly | HRB decision |
|---|---|---|---|
| AmanSoft Al Mohasib Al Shamel | Accounting, invoicing, inventory, POS and electronic-invoicing marketing claims | API, webhook, read-only credential model, schema, callback validation | `UNCONFIGURED` until vendor-specific documentation and owner authorization are reviewed |
| Al Mohasib Al Shamel ERP | Accounting, invoicing, inventory/retail positioning and electronic-invoicing marketing claims | API, webhook, supported edition and read-only scope | `UNCONFIGURED` until exact vendor/edition and official interface are supplied |
| ONVIF Profile T | IP video, motion/tamper alarm events and metadata streaming | Business authorization to ingest any video stream | Store only permitted reduced event metadata; video is out of scope |
| ONVIF Profile M | Event/metadata interfaces, generic object classification and optional MQTT | Legal basis to ingest plates, faces or images | HRB rejects plate, face, biometric and media fields even when a device can technically provide them |

## Required acceptance sequence

1. The owner identifies the exact vendor, edition, deployment location and data controller for each POS, camera/NVR and accounting source.
2. The vendor provides official integration documentation and a least-privilege read-only credential method, if available. A source with no such interface is limited to a signed export/CSV route.
3. The owner creates a time-bound source handoff and a source mirror records `READ_ONLY` with `write_back_enabled=false`.
4. A disposable PostgreSQL test uses synthetic receipts/events, signatures/idempotency and a scope map before any production admission decision.
5. HRB exposes `ACTIVE` only after an approved adapter health receipt. Until then it shows `UNCONFIGURED` or `PENDING_APPROVAL`.

No provider credential, camera media, production source event or real accounting/POS record was accessed for this research.

## References

[1]: https://amansoft.pro/ "المحاسب الشامل ERP — أمان سوفت"
[2]: https://almohasibalshamel.com/ "المحاسب الشامل ERP"
[3]: https://www.onvif.org/profiles/profile-t/ "ONVIF Profile T"
[4]: https://www.onvif.org/profiles/profile-m/ "ONVIF Profile M"
