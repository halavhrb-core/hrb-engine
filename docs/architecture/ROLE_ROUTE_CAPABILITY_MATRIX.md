# مصفوفة المسارات والقدرات الكنسية في HRB

> **مولّدة آليًا:** لا تُحرر يدويًا. شغّل `node scripts/generate-role-route-capability-matrix.mjs` بعد أي تعديل على `server/auth/rbac.ts` أو `shared/platform-owner-routes.ts`.

## نماذج التجربة

| الشخصية | نقطة الدخول الكنسية | نطاق البيانات | ما لا يمكن الوصول إليه |
|---|---|---|---|
| مالك HRB | `/admin/platform` | المنصة والمستأجرون بحسب إجراءات المالك الخادمية | لا شيء يتجاوز إجراءات الموافقة والتدقيق |
| مدير المستأجر | `/admin` | مؤسسة واحدة ووحداتها المفعّلة | إدارة المنصة، المستأجرون الآخرون، مزودو الذكاء الاصطناعي وإعدادات Microsoft العامة |
| المستخدم الداخلي | `/` | وحدات المؤسسة التي تحمل صلاحيتها | إعدادات الإدارة ومسارات المالك |
| المستفيد الخارجي | `/m/client` | عميل واحد فقط عبر `external_customer_access` النشطة | تنقل المؤسسة، شحنات أو فواتير عملاء آخرين، أي إعداد إداري |
| الزائر أو التجربة | `/` قبل تسجيل الدخول | محتوى عام فقط | كل بيانات الأعمال وكل الإجراءات المحمية |

## قواعد العزل

| القاعدة | مصدر التنفيذ |
|---|---|
| ملكية المنصة ليست مرادفًا لدور `admin` | `PLATFORM_OWNER_USER_IDS` + `isPlatformOwnerIdentity` |
| مدير المستأجر لا يجتاز رابط مالك المنصة المباشر | `checkRouteAccess` + `isPlatformOwnerRoute` |
| المستفيد لا يستنتج عميله من البريد أو الطلب | `external_customer_access` صريحة ومقيدة بـ`tenant_id` |
| مخرجات المستفيد لا تعرض إلا `customer_id` المرتبط | `externalCustomerPortal` مع فلاتر مستأجر + عميل |
| المحاسبة تملك نقطة دخول واحدة | `/accounting`، وروابط `/sectors/accounting` و`/sectors/finance` تحوّل إليها |

## خريطة المسارات الداخلية

| المسار | وحدة RBAC | مالك HRB فقط | نطاق العرض |
|---|---:|---:|---|
| `/` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/banks` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/chart-of-accounts` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/cost-centers` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/fixed-assets` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/general-ledger` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/invoices` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/journal-entries` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/payables` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/receivables` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/reports` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/tax-zakat` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/accounting/trial-balance` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/admin` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/agent-console` | `admin` | نعم | مالك HRB فقط |
| `/admin/audit-log` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/capability-matrix` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/context-map` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/modules` | `admin` | نعم | مالك HRB فقط |
| `/admin/platform` | `admin` | نعم | مالك HRB فقط |
| `/admin/platform-monitor` | `admin` | نعم | مالك HRB فقط |
| `/admin/readiness-overview` | `admin` | نعم | مالك HRB فقط |
| `/admin/roles` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/schema-registry` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/admin/source-manager` | `admin` | نعم | مالك HRB فقط |
| `/admin/tenants` | `admin` | نعم | مالك HRB فقط |
| `/admin/users` | `admin` | لا | إدارة المستأجر وفق RBAC |
| `/alerts` | `alerts` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/analytics` | `analytics` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/command` | `admin` | نعم | مالك HRB فقط |
| `/crm` | `crm` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/crm/complaints` | `crm` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/crm/contracts` | `crm` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/crm/quotations` | `crm` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/dashboard` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/documents` | `documents` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/documents/approvals` | `documents` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/documents/archive` | `documents` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/documents/search` | `documents` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/driver` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/fleet` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/attendance` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/employees` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/leaves` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/org-chart` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/payroll` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/performance` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/recruitment` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hr/training` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/hub` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/insurance` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/integrations` | `integrations` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/count` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/dead-stock` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/items` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/movements` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/spare-parts` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/inventory/spare-parts-dispatch` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/live` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations` | `locations` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations/branches` | `locations` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations/factories` | `manufacturing` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations/farms` | `agriculture` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations/stores` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/locations/warehouses` | `locations` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/customers` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/customers-list` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/drivers` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/expenses` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/fleet` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/fleet-list` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/incidents` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/linked-transactions` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/shipments` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/shipments-list` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/tracking` | `tracking` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/transport-requests` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/trips` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/logistics/trips-list` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/m/driver` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/modules` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/monitoring` | `monitoring` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/monitoring/cameras` | `monitoring` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/monitoring/goods` | `monitoring` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/monitoring/sensors` | `monitoring` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/notifications` | `notifications` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/onboarding` | `settings` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/pricing` | `admin` | نعم | مالك HRB فقط |
| `/privacy` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/boq` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/contracts` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/list` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/progress-claims` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/quality-safety` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/resources` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/projects/schedule` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/reports` | `reports` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/reports/center` | `reports` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/retail` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/retail/customers` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/retail/pos` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/retail/products` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/retail/reports` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/accounting` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/agriculture` | `agriculture` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/ai` | `admin` | نعم | مالك HRB فقط |
| `/sectors/audit-readiness` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/crm` | `crm` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/finance` | `accounting` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/hr` | `hr` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/integrations` | `integrations` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/inventory` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/logistics` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/maintenance` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/manufacturing` | `manufacturing` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/matching` | `fleet` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/monitoring` | `monitoring` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/projects` | `projects` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/retail` | `retail` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/sectors/warehouse` | `inventory` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/settings` | `settings` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/settings/activity-log` | `settings` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/settings/ai-providers` | `settings` | نعم | مالك HRB فقط |
| `/settings/api-keys` | `settings` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/subscriber` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/tasks` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/templates` | `admin` | نعم | مالك HRB فقط |
| `/tracking` | `tracking` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/warehouse` | `warehouse` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/warehouse/inventory` | `warehouse` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/warehouse/items` | `warehouse` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/warehouse/movements` | `warehouse` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/warehouse/purchase-orders` | `warehouse` | لا | وحدة المستأجر المفعّلة وفق RBAC |
| `/workspace` | `dashboard` | لا | وحدة المستأجر المفعّلة وفق RBAC |

## مسارات مستقلة عن خريطة RBAC الداخلية

| المسار | الحارس الفعلي | سبب الاستقلال |
|---|---|---|
| `/m/client` و`/client` | جلسة مصادق عليها + `externalCustomerPortal` + علاقة حساب-عميل نشطة | بوابة مستفيد خارجية، وليست وحدة أسطول للمستأجر |
| `/login` و`/privacy` | سياسة عامة محددة | مسارات عامة قبل أو خارج جلسة الأعمال |
