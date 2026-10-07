#!/usr/bin/env node
/**
 * Read-only source inventory. Does not inspect runtime settings, credentials,
 * customer data or contact providers. Source presence never establishes readiness.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const channels = [
  ['whatsapp', ['shared/social-service-urls.ts','server/integrations/whatsapp.ts','server/integrations/whatsappWebhook.ts','server/integrations/customerCredentialProbe.ts'], 'Verify HRB-owned number and Meta authorization; test delivery and signed status.'],
  ['telegram', ['shared/social-service-urls.ts','server/integrations/customerCredentialProbe.ts'], 'Verify HRB-owned bot; implement and test messaging through existing tenant integration.'],
  ...['instagram','facebook','tiktok','youtube','linkedin','x'].map(id => [id, ['shared/social-service-urls.ts'], 'Resolve existing HRB account and official capabilities; authorization and live execution pending.']),
  ['snapchat', [], 'Resolve HRB Public Profile and Ads account; approved API access pending.'],
  ['email', [], 'Inventory actual corporate mailbox and delivery provider; this source audit does not inspect runtime configuration.'],
  ['voice_sms', [], 'Resolve business number, regional provider and required calling/SMS capabilities.'],
];
const evidence = path => {
  const full = resolve(root, path);
  if (!existsSync(full)) return { path, exists: false };
  const bytes = readFileSync(full);
  return { path, exists: true, sha256: createHash('sha256').update(bytes).digest('hex') };
};
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  repository: 'halavhrb-core/hrb-engine',
  canonicalBranch: 'hrb-phase3-orchestration',
  sourceSha: execFileSync('git', ['rev-parse','HEAD'], {cwd:root,encoding:'utf8'}).trim(),
  scope: 'SOURCE_INVENTORY_ONLY',
  runtimeVerified: false,
  externalRequests: 0,
  externalMutations: 0,
  accountCreation: 0,
  channels: channels.map(([id, paths, nextAction]) => ({
    id,
    liveStatus: 'UNVERIFIED',
    sourceReferences: paths.map(evidence),
    nextAction,
  })),
  content: {
    text: { sourceReferences: [evidence('shared/content-production.ts')], liveStatus:'UNVERIFIED' },
    renderedVideo: { liveStatus:'UNVERIFIED', nextAction:'Resume existing content-production task: render worker, storage round trip and receipt.' },
    publishing: { liveStatus:'UNVERIFIED', nextAction:'Provider-specific durable dispatch, idempotency and published URL receipt.' },
    advertising: { liveStatus:'UNVERIFIED', nextAction:'Authorized account insights first; mutations need scoped budget and limits.' },
  },
};
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
