// One standalone showcase file. No runtime JS, forms, assets or tenant data.
// HRB_RUNTIME_ZONE=showcase node scripts/build-office-showcase.mjs <new-directory>
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const intake = "https://hrb.it.com/crm";
const hash = text => createHash("sha256").update(text);
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Fixed icons and labels. Neither service metadata nor page URLs supply markup.
const sections = {
  civil: "M4 5h16v14H4z M14 10h3m-3 4h3 M7 15q2-3 4 0 M9 9a1 1 0 1 0 .01 0",
  passport: "M5 3h14v18H5z M8 10a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M8 10h8 M12 6v8 M9 17h6",
  labor: "M3 7h18v13H3z M8 7V4h8v3 M3 11l9 3 9-3 M12 13v3",
  business: "M4 21V4h11v17 M15 10h5v11 M2 21h20 M8 8h3m-3 4h3m-3 4h3",
  justice: "M12 3v17 M4 6h16 M7 21h10 M5 6l-3 8h6z M19 6l-3 8h6z",
};

const css = `
*{box-sizing:border-box}
:root{--blue:#1e40af;--ink:#122342;--soft:#536683;--line:#dae4f0}
body{margin:0;background:#f7f9fd;color:var(--ink);font:16px/1.65 Tahoma,Arial,sans-serif}
main,header,footer{width:min(1130px,92%);margin:auto}
a{color:inherit;text-decoration:none}
a:focus-visible{outline:3px solid #cb6400;outline-offset:4px}
header,footer,.brand,.privacy,h2,nav a,.action{display:flex;align-items:center;gap:.75rem}
header,footer{justify-content:space-between;padding:1.25rem 0}
.brand{font:bold 1.3rem Arial,sans-serif;letter-spacing:.03em}
header small,footer{font-size:.91rem;color:var(--soft)}
.hero{position:relative;isolation:isolate;overflow:hidden;border-radius:24px;background:linear-gradient(115deg,#2257c2,#172e6d);color:white;padding:clamp(1.4rem,4vw,3.5rem)}
.hero:before{content:"";position:absolute;inset:auto auto -175px -75px;width:400px;height:400px;border:1px solid #ffffff32;border-radius:50%;box-shadow:0 0 0 45px #ffffff09,0 0 0 95px #ffffff09,0 0 0 145px #ffffff09;z-index:-1}
.hero strong{font-size:.95rem;color:#c9e9ff}
h1{font-size:clamp(1.7rem,4vw,3rem);margin:.2em 0;line-height:1.36}
p{margin:0}
.hero p{max-width:45rem;color:#edf5ff}
nav{display:grid;grid-template-columns:repeat(5,1fr);gap:.6rem;margin:1.15rem 0}
nav a{padding:.85rem;background:white;border-radius:12px;border:1px solid var(--line);font-weight:bold;font-size:.95rem}
nav a:hover,.action:hover{background:#eef4ff;color:var(--blue)}
nav svg,.privacy svg{color:var(--blue);flex:none}
.privacy{background:#eaf1ff;color:#19376b;padding:1rem;border-radius:12px;margin-bottom:1.5rem}
.privacy p{flex:1;font-size:.93rem}
.action{padding:.5rem .95rem;border-radius:9px;background:var(--blue);color:white;font-weight:bold;border:1px solid var(--blue)}
section{scroll-margin-top:1rem;padding:1rem 0}
h2{margin:0 0 .8rem;font-size:1.35rem}
h2 small{font-size:.83rem;color:var(--blue);background:#e5edff;border-radius:18px;padding:.1rem .7rem}
h2 a{margin-inline-start:auto;font-size:.88rem;font-weight:normal;color:var(--blue);padding:.5rem}
section:target h2{color:var(--blue)}
ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.65rem}
li{display:flex;align-items:baseline;gap:.75rem;background:white;border:1px solid var(--line);padding:1rem;border-radius:12px;overflow-wrap:anywhere}
li span{font:600 .85rem/1.8 Arial,sans-serif;color:#435ead;flex:none}
footer{border-top:1px solid var(--line);margin-top:1.3rem;padding-bottom:2.2rem}
@media(max-width:920px){nav{grid-template-columns:repeat(3,1fr)}ul{grid-template-columns:repeat(2,minmax(0,1fr))}.privacy{flex-wrap:wrap}.privacy p{flex-basis:80%}}
@media(max-width:650px){nav{grid-template-columns:repeat(2,minmax(0,1fr))}nav a{padding:.65rem;gap:.4rem;font-size:.88rem}nav a:last-child{grid-column:1/-1}ul{grid-template-columns:1fr}li{padding:.8rem}h2{font-size:1.07rem;gap:.5rem}.privacy{align-items:start}.action{width:100%;justify-content:center}footer{display:block}.hero{border-radius:16px}section{padding:.7rem 0}}
`;

function icon(path) {
  return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
}

export async function buildShowcase(output) {
  // Check before importing the catalog or creating any file. Refuse even empty DB bindings.
  if (process.env.HRB_RUNTIME_ZONE !== "showcase") throw new Error("SHOWCASE_ZONE_REQUIRED");
  const binding = /(?:^|_)(?:DATABASE|DB|POSTGRES(?:QL)?|REDIS|PG(?:HOST|PORT|USER|PASSWORD|DATABASE|SERVICE|PASSFILE|URL)?)(?:_|$)/i;
  if (Object.keys(process.env).some(key => binding.test(key))) throw new Error("SHOWCASE_DATABASE_BINDING");
  const verified = process.env.HRB_SOVEREIGN_INTAKE_VERIFIED === "true";
  const { SERVICES, GROUPS } = await import("../shared/office-services.mjs");
  const catalog = SERVICES.map(({ id, title, group }) => ({ id, title, group }));
  if (catalog.length !== 40 || new Set(catalog.map(row => row.id)).size !== 40 ||
      !catalog.every(row => Object.hasOwn(sections, row.group) &&
        /^[a-z][a-z0-9-]{1,63}$/.test(row.id) && row.title.trim())) throw new Error("OFFICE_CATALOG_INVALID");

  const groups = Object.keys(sections);
  const navigation = groups.map(key => `<a href="#${key}">${icon(sections[key])}${escape(GROUPS[key])}</a>`).join("\n");
  let index = 0;
  const lists = groups.map(key => {
    const rows = catalog.filter(row => row.group === key);
    if (!rows.length) throw new Error("OFFICE_CATEGORY_EMPTY");
    const cards = rows.map(row => `<li id="service-${row.id}"><span aria-hidden="true" dir="ltr">${String(++index).padStart(2, "0")}</span>${escape(row.title)}</li>`).join("\n");
    return `<section id="${key}" aria-labelledby="label-${key}">
<h2 id="label-${key}">${escape(GROUPS[key])}<small>${rows.length}</small><a href="#categories">للأقسام ↑</a></h2>
<ul>${cards}</ul></section>`;
  }).join("\n");
  const action = verified
    ? `<a class="action" rel="noreferrer noopener" referrerpolicy="no-referrer" href="${intake}">الدخول إلى حساب المنشأة ←</a>`
    : "";
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; connect-src 'none'; form-action 'none'; script-src 'none'; object-src 'none'; style-src 'sha256-${hash(css).digest("base64")}'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>دليل الخدمات المكتبية | HRB</title>
<style>${css}</style>
</head>
<body>
<header><div dir="ltr" class="brand"><svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36"><rect width="36" height="36" fill="#1e40af" rx="8"/><path fill="#fff" d="M8 9h5v7h10V9h5v18h-5v-7H13v7H8z"/><circle cx="28" cy="8" r="2" fill="#60a5fa"/></svg>HRB</div><small>خدمات الأفراد والمنشآت</small></header>
<main>
<div class="hero"><strong>٤٠ خدمة في خمسة أقسام</strong><h1>دليل الخدمات المكتبية</h1>
<p>اختر القسم الذي يناسب معاملتك لتتصفّح خدماته. تحقّق من شروط الخدمة وتوافرها لدى الجهة المختصة قبل التقديم.</p></div>
<nav id="categories" aria-label="أقسام الدليل">${navigation}</nav>
<aside class="privacy">${icon("M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3")}
<p><strong>حماية مستنداتك</strong><br>هذه الصفحة للعرض فقط. لا تشارك وثائق الهوية أو البيانات البنكية في المحادثات أو التذاكر أو النماذج العامة.</p>${action}</aside>
${lists}
</main>
<footer><span>HRB · دليل الخدمات المكتبية</span><span>راجع الجهة المختصة لإتمام المعاملة.</span></footer>
</body></html>\n`;
  mkdirSync(output, { mode: 0o755 }); // New directory only; do not mix with any prior build.
  writeFileSync(join(output, "index.html"), html, { flag: "wx", mode: 0o644 });
  return { services: catalog.length, categories: groups.length, intakeLink: verified, sha256: hash(html).digest("hex") };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Expected one new output directory");
  console.log(JSON.stringify(await buildShowcase(resolve(process.argv[2]))));
}
