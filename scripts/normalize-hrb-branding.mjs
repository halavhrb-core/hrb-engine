#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const write = process.argv.includes('--write');
const check = process.argv.includes('--check') || !write;

const allowedExt = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.html', '.md', '.txt', '.sh', '.yml', '.yaml', '.sql', '.body', '.css', '.xml', '.toml', '.ini'
]);

const skipDirNames = new Set(['.git', 'node_modules', 'dist', 'coverage', '.next', '.cache']);
const skipPathFragments = [
  '/docs/_archive/',
  '/docs/consolidation/source-variants/',
  '/python-backend/docs/_archive/'
];

const explicitRootFiles = new Set(['title.txt', 'status.txt', 'manifest.json.body', 'template.json']);
const operationalRoots = ['client', 'server', 'shared', 'scripts', 'docs', 'backend', 'platforms'];

const forbiddenBrandPatterns = [
  /برق\s+غيث/giu,
  /برق\s+خير/giu,
  /Burq\s+Ghaith/giu,
  /Barq\s+Ghaith/giu,
  /burq[-_ ]ghaith/giu,
];

const replacements = [
  [/HRB ENGINE\s*[—-]\s*منصة\s+برق\s+(?:غيث|خير)/giu, 'HRB — منصة إدارة الأعمال التكاملية'],
  [/منصة\s+HRB\s+برق\s+(?:غيث|خير)/giu, 'HRB — منصة إدارة الأعمال التكاملية'],
  [/منصة\s+برق\s+(?:غيث|خير)/giu, 'منصة HRB'],
  [/شركة\s+برق\s+(?:غيث|خير)/giu, 'العميل'],
  [/برق\s+(?:غيث|خير)/giu, 'HRB'],
  [/Burq\s+Ghaith/giu, 'HRB'],
  [/Barq\s+Ghaith/giu, 'HRB'],
  [/burq[-_ ]ghaith/giu, 'hrb'],
];

function isSkipped(abs) {
  const normalized = abs.replaceAll('\\', '/');
  return skipPathFragments.some(fragment => normalized.includes(fragment));
}

function walk(abs, out) {
  if (!fs.existsSync(abs) || isSkipped(abs)) return;
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    if (skipDirNames.has(path.basename(abs))) return;
    for (const name of fs.readdirSync(abs)) walk(path.join(abs, name), out);
    return;
  }
  const rel = path.relative(root, abs).replaceAll('\\', '/');
  if (!allowedExt.has(path.extname(abs)) && !explicitRootFiles.has(rel)) return;
  if (st.size > 2_000_000) return;
  out.push(abs);
}

const files = [];
for (const rel of operationalRoots) walk(path.join(root, rel), files);
for (const rel of explicitRootFiles) walk(path.join(root, rel), files);

const changed = [];
for (const file of files) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
  const original = text;
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);

  // Branding-sensitive global surfaces must describe HRB as a multi-sector business platform.
  const rel = path.relative(root, file).replaceAll('\\', '/');
  if (rel === 'client/public/manifest.json' || rel === 'manifest.json.body') {
    text = text
      .replace(/منصة إدارة النقل واللوجستيات/gu, 'منصة HRB لإدارة الأعمال التكاملية متعددة القطاعات')
      .replace(/"categories"\s*:\s*\[\s*"business"\s*,\s*"logistics"\s*,\s*"transportation"\s*\]/gu, '"categories": ["business", "productivity", "finance"]')
      .replace(/"categories":\["business","logistics","transportation"\]/gu, '"categories":["business","productivity","finance"]');
  }
  if (rel === 'client/src/pages/Login.tsx') {
    text = text
      .replace('<Truck size={24} className="text-white" />', '<Building2 size={24} className="text-white" />')
      .replace('Shield, Truck, Mail,', 'Shield, Mail,')
      .replace('إدارة العمليات المتكاملة لإدارة الأعمال', 'منصة إدارة الأعمال التكاملية متعددة القطاعات');
  }

  if (text !== original) {
    changed.push(rel);
    if (write) fs.writeFileSync(file, text, 'utf8');
  }
}

const violations = [];
for (const file of files) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
  const rel = path.relative(root, file).replaceAll('\\', '/');
  for (const pattern of forbiddenBrandPatterns) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) violations.push(`${rel}: forbidden customer branding`);
  }
}

const identityFiles = [
  'client/index.html',
  'client/public/manifest.json',
  'client/src/pages/Login.tsx',
  'client/src/pages/LandingPage.tsx',
  'client/src/components/HRBLayout.tsx',
];
for (const rel of identityFiles) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  if (/منصة\s+إدارة\s+(?:النقل|اللوجستيات)|منصة\s+(?:النقل|اللوجستيات)/u.test(text)) {
    violations.push(`${rel}: logistics is presented as platform identity`);
  }
}

if (write) console.log(`BRAND_NORMALIZE_CHANGED=${changed.length}`);
for (const rel of changed) console.log(`BRAND_CHANGED=${rel}`);
if (violations.length) {
  for (const v of [...new Set(violations)].sort()) console.error(`BRAND_VIOLATION=${v}`);
  process.exit(2);
}
console.log('HRB_PLATFORM_IDENTITY=PASS');
console.log('FORBIDDEN_CUSTOMER_BRAND_COUNT=0');
console.log('LOGISTICS_IDENTITY=SECTOR_ONLY');
