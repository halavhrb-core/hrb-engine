#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const roots=['client/index.html','client/public/manifest.json','client/src','server'];
const files=[];
function walk(p){ if(!fs.existsSync(p)) return; const st=fs.statSync(p); if(st.isDirectory()){for(const n of fs.readdirSync(p)) walk(path.join(p,n)); return;} if(!/\.(tsx?|jsx?|mjs|cjs|html|json)$/.test(p)) return; if(/\.(test|spec)\./.test(p)) return; files.push(p); }
for(const r of roots) walk(path.join(root,r));
const bad=[];
const forbidden=[/برق\s+(?:غيث|خير)/iu,/Burq\s+Ghaith/iu,/Barq\s+Ghaith/iu];
for(const f of files){const s=fs.readFileSync(f,'utf8'); for(const re of forbidden){if(re.test(s)){bad.push(path.relative(root,f));break;}}}
const identityFiles=['client/index.html','client/public/manifest.json','client/src/pages/Login.tsx','client/src/components/HRBLayout.tsx'];
for(const rel of identityFiles){const f=path.join(root,rel); if(!fs.existsSync(f)) continue; const s=fs.readFileSync(f,'utf8'); if(/HRB\s+اللوجستية|منصة\s+HRB[^\n]{0,30}اللوجست/iu.test(s)) bad.push(rel+':LOGISTICS_AS_PLATFORM_IDENTITY');}
if(bad.length){for(const x of [...new Set(bad)].sort()) console.error('BRAND_VIOLATION='+x); process.exit(2);}
console.log('HRB_PLATFORM_IDENTITY=PASS');
console.log('FORBIDDEN_CUSTOMER_BRAND_COUNT=0');
console.log('LOGISTICS_IDENTITY=SECTOR_ONLY');
