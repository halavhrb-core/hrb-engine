# HRB content production pipeline — 2026-10-13

## Current truth

The existing owner page at `/admin/platform/content` proofreads supplied text and prepares uploaded image/video files. HRB also has tenant-scoped article, ad-copy, social-post and video-script drafts, an image gateway, private object storage and local Sharp/FFmpeg processing. These parts are not yet one durable article-to-render-to-publish workflow, and no rendered generative-video SLA is accepted.

## Implemented in this round

`shared/content-production.ts` now owns one nine-stage order: brief → article → campaign copy/script → visual and voice legs in parallel → video compose → review → publish draft. Its critical path is 810 seconds against a 900-second ceiling. Duplicate stages, dependency-order errors, invalid budgets, SLA overflow and external effects before the final publish-draft stage fail closed. Eleven focused tests pass.

This is a contract and release guard, not a claim that HRB now renders a full video. Runtime work is tracked as CP-03 through CP-12 in `docs/operations/evidence/HRB_CONTENT_PIPELINE_20261013.json`.

## Provider policy

Reuse the existing HRB text gateway, image-provider slot, S3-compatible storage, NATS, Sharp and FFmpeg. Do not install a vendor SDK until a provider wins a synthetic Arabic benchmark. Current shortlist:

- Runway Dev for a first short-video API pilot: https://docs.dev.runwayml.com/
- Google Veo for a high-fidelity/native-audio comparison: https://ai.google.dev/gemini-api/docs/video
- Adobe Firefly for brand-governed image/video and batch workflows: https://developer.adobe.com/firefly-services/docs/firefly-api/api/
- OpenAI TTS as a voice candidate, subject to Arabic quality and disclosure acceptance: https://developers.openai.com/api/docs/guides/text-to-speech

Publishing stays draft-only and uses official channel APIs. No subscription, external publication, customer write or production deployment was performed.

## Exact-SHA verification

Candidate `74da0d3fc9424eb39369e83ed0b28a3d50ba23a9` passed Canonical CI, Security and Tenant CI, Security CI, Execution Pulse and Brand Identity Cleanup. This does not prove the rendered-video runtime or production deployment.
