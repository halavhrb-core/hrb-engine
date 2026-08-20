#!/usr/bin/env node
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const rbac = readFileSync(resolve(root, "server/auth/rbac.ts"), "utf8");
const ownerRoutes = readFileSync(resolve(root, "shared/platform-owner-routes.ts"), "utf8");

const routePairs = [...rbac.matchAll(/^\s+"([^"]+)":\s+"([^"]+)",?$/gm)]
  .map(([, route, module]) => ({ route, module }))
  .sort((a, b) => a.route.localeCompare(b.route));
const ownerPrefixes = [...ownerRoutes.matchAll(/^\s+"([^"]+)",?$/gm)]
  .map(([, route]) => route);

const rows = routePairs.map(({ route, module }) => {
  const ownerOnly = ownerPrefixes.some(prefix => route === prefix || route.startsWith(`${prefix}/`));
  return `| \`${route}\` | \`${module}\` | ${ownerOnly ? "نعم" : "لا"} | ${ownerOnly ? "مالك HRB فقط" : module === "admin" ? "إدارة المستأجر وفق RBAC" : "وحدة المستأجر المفعّلة وفق RBAC"} |`;
});

const output = `# مصفوفة المسارات والقدرات الكنسية في HRB

> **مولّدة آليًا:** لا تُحرر يدويًا. شغّل \`node scripts/generate-role-route-capability-matrix.mjs\` بعد أي تعديل على \`server/auth/rbac.ts\` أو \`shared/platform-owner-routes.ts\`.

## نماذج التجربة

| الشخصية | نقطة الدخول الكنسية | نطاق البيانات | ما لا يمكن الوصول إليه |
|---|---|---|---|
| مالك HRB | \`/admin/platform\` | المنصة والمستأجرون بحسب إجراءات المالك الخادمية | لا شيء يتجاوز إجراءات الموافقة والتدقيق |
| مدير المستأجر | \`/admin\` | مؤسسة واحدة ووحداتها المفعّلة | إدارة المنصة، المستأجرون الآخرون، مزودو الذكاء الاصطناعي وإعدادات Microsoft العامة |
| المستخدم الداخلي | \`/\` | وحدات المؤسسة التي تحمل صلاحيتها | إعدادات الإدارة ومسارات المالك |
| المستفيد الخارجي | \`/m/client\` | عميل واحد فقط عبر \`external_customer_access\` النشطة | تنقل المؤسسة، شحنات أو فواتير عملاء آخرين، أي إعداد إداري |
| الزائر أو التجربة | \`/\` قبل تسجيل الدخول | محتوى عام فقط | كل بيانات الأعمال وكل الإجراءات المحمية |

## قواعد العزل

| القاعدة | مصدر التنفيذ |
|---|---|
| ملكية المنصة ليست مرادفًا لدور \`admin\` | \`PLATFORM_OWNER_USER_IDS\` + \`isPlatformOwnerIdentity\` |
| مدير المستأجر لا يجتاز رابط مالك المنصة المباشر | \`checkRouteAccess\` + \`isPlatformOwnerRoute\` |
| المستفيد لا يستنتج عميله من البريد أو الطلب | \`external_customer_access\` صريحة ومقيدة بـ\`tenant_id\` |
| مخرجات المستفيد لا تعرض إلا \`customer_id\` المرتبط | \`externalCustomerPortal\` مع فلاتر مستأجر + عميل |
| المحاسبة تملك نقطة دخول واحدة | \`/accounting\`، وروابط \`/sectors/accounting\` و\`/sectors/finance\` تحوّل إليها |

## خريطة المسارات الداخلية

| المسار | وحدة RBAC | مالك HRB فقط | نطاق العرض |
|---|---:|---:|---|
${rows.join("\n")}

## مسارات مستقلة عن خريطة RBAC الداخلية

| المسار | الحارس الفعلي | سبب الاستقلال |
|---|---|---|
| \`/m/client\` و\`/client\` | جلسة مصادق عليها + \`externalCustomerPortal\` + علاقة حساب-عميل نشطة | بوابة مستفيد خارجية، وليست وحدة أسطول للمستأجر |
| \`/login\` و\`/privacy\` | سياسة عامة محددة | مسارات عامة قبل أو خارج جلسة الأعمال |
`;

const destination = resolve(root, "docs/architecture/ROLE_ROUTE_CAPABILITY_MATRIX.md");
mkdirSync(resolve(root, "docs/architecture"), { recursive: true });
writeFileSync(destination, output, "utf8");
console.log(`MATRIX=${destination}`);
console.log(`ROUTES=${routePairs.length}`);
console.log(`OWNER_PREFIXES=${ownerPrefixes.length}`);
