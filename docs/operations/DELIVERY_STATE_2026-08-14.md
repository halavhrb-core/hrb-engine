# حالة التسليم — HRB-MMEEO-001

## المستودع الرسمي
- Repo: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration` (الفرع الوحيد المدفوع — لا مستودع بديل، لا دمج في main)
- **SHA النهائي: `edf64c7c339c8935f02859006510abdf2f55b9cd`**
- الدفع: `d64cc399..431a188c` ثم `431a188c..edf64c7c` — fast-forward، بلا قسر
- كوميتات مضافة: 386
- كوميتات فُقدت: 0 (فُحص قبل الدفع: `git rev-list --count HEAD..origin/hrb-phase3-orchestration` = 0)
- `git status --porcelain` = 0 سطر → GitHub مطابق حرفياً للنسخة المختبرة

## Draft PR #7
- العنوان: HRB ENGINE — unified orchestration, release hardening and verified platform state
- head: `hrb-phase3-orchestration` @ `edf64c7c` ✅ (مطابق)
- base: `main` — **لم يُدمج** (isDraft: true, state: OPEN)

## البوابات
| البوابة | النتيجة |
|---|---|
| pnpm check (client) | 0 خطأ |
| pnpm check (server) | 0 خطأ |
| pnpm test | **406/406 ناجحة، 37/37 ملفاً** |
| pnpm build | نجح (dist/index.js 558.6kb) |
| pnpm start (production) | يعمل على المنفذ 3001 |
| PostgreSQL | 89 جدولاً مطبَّقاً |

بداية الجلسة: 257 خطأ ترجمة، 366/412 اختباراً، 31 جدولاً.

## الروابط
- المعاينة/الخادم: https://3001-ieyudzzj8u0v4q868ur56-941074de.sg1.manus.computer
- المسارات المتحقَّقة (HTTP 200): `/` `/login` `/dashboard` `/privacy` `/logistics/shipments` `/logistics/fleet` `/inventory/spare-parts`
- العزل مُثبت على الإنترنت المكشوف: `drivers.list` و`dashboard.stats` → **401 UNAUTHORIZED**

## CI
`gh run list` → HTTP 403 Resource not accessible by integration.
التوكن المتاح لا يملك صلاحية قراءة Actions. **لا أستطيع تأكيد أن CI أنشأ Jobs** — لا أزعم نجاحه ولا فشله.
الدليل الحالي من التشغيل الإنتاجي الفعلي، لا من GitHub Actions.

## أعطال P0 المغلقة (7)
1. `DEMO_USERS` — 3 كلمات مرور نصية + `permissions:["*"]` في `server/auth/router.ts`
2. توكن base64 غير موقّع يمنح `role:"admin"` في `server/_core/context.ts`
3. `assertEnterpriseAccess` تمنح كل الصلاحيات عند سقوط القاعدة → `SERVICE_UNAVAILABLE`
4. حقن SQL في `server/routers/accounting.ts` — 7 مواضع دمج نصي + `tenant_id='default'` مثبت
5. 14 مساراً `publicProcedure` على بيانات شخصية (سائقون + عملاء بلا مصادقة)
6. `modules.ts` يرفض كل طلب بـFORBIDDEN — فحصان رقميان على مفتاح نصي
7. `modules.current` "وضع تجريبي" يمنح `permissions:["*"]` + `role:"admin"` + 14 وحدة عند غياب القاعدة

## الاستقلال السيادي
| الملف | قبل | بعد |
|---|---|---|
| `server/_core/map.ts` | وسيط منصة التطوير + مفتاحها | `maps.googleapis.com` + `GOOGLE_MAPS_SERVER_API_KEY` |
| `server/storage.ts` | توقيع بمفتاح المنصة | S3 سعودي بمفاتيح HRB |

**حدّان معلنان — الميزتان معطّلتان حتى تُضبط:**
- `GOOGLE_MAPS_SERVER_API_KEY` (مفتاح باسم الشركة)
- `HRB_S3_ENDPOINT` / `HRB_S3_BUCKET` / `HRB_S3_REGION` / `HRB_S3_ACCESS_KEY_ID` / `HRB_S3_SECRET_ACCESS_KEY`

كلاهما يفشل بصوت عالٍ ويُسمّي المتغيّر الناقص. لا رجوع صامت لوسيط.

## 11 رابطاً ميتاً أُصلح (client/src/components/HRBLayout.tsx)
| الزرّ | كان يشير إلى | صار |
|---|---|---|
| الأسطول | `/sectors/logistics` ✗ | `/logistics/fleet` |
| الشحنات | `/sectors/logistics` ✗ | `/logistics/shipments` |
| الرحلات | `/sectors/logistics` ✗ | `/logistics/trips` |
| العملاء | `/sectors/crm` ✗ | `/logistics/customers` |
| الموظفون | `/sectors/hr` ✗ | `/hr/employees` |
| الفواتير | `/sectors/accounting` ✗ | `/accounting/receivables` |
| **قطع الغيار** | `/sectors/inventory` ✗ | `/inventory/spare-parts` |
| + 4 في الشريط السفلي للجوال (شريط السائق) | | |

**السبب**: نمط تسمية `/sectors/*` كتبه من بنى الشريط، ولم يُنفَّذ في التوجيه. الصفحات موجودة، الأزرار موجودة، ولا شيء يربطهما.

وأُضيف مسارَان لم يكن لهما عنوان:
- `/dashboard` — كانت اللوحة على `index` فقط، والشريط يشير إليها مرتين
- `/privacy` — **PrivacyCenter لم يكن له مسار إطلاقاً** (جدول + مسار + صفحة مبنية، وحقّ PDPL بلا عنوان)

## استرداد لا بناء
| ما استُردّ | من | الحقيقة |
|---|---|---|
| `systemRouter.ts` (9 إجراءات) | `integration/hrb-unified-production-candidate` | 3,201 بايت هناك مقابل 709 في main — الدمج أسقط 78% |
| `normalizePermissions` | `agent/financial-platform-isolated-v2` | مفقودة من main، موجودة في 3 فروع |
| محرّكات المطابقة (5 ملفات + اختبارات) | كانت في المستودع غير مسجّلة | matcher/reputation/geo/pricing/visibility |

**قرار**: لم أستبدل `rbac.ts` كاملاً — نسختي المحلية أحدث (فيها `recordAuditEvent` و22 وحدة صريحة ومسارات جوال). استرددتُ الدالة وحدها. الاستبدال الكامل كان سيُسقط عملاً باسم الاسترداد.

## ترحيلات جديدة في هذه الجلسة
- `0018` — `shipments.cargo_type` (تقييم مطالبة الناقل) + `customers.commercial_reg_no` (الفاتورة الإلكترونية B2B) + `vehicles.make`/`color` (كان النموذج يجمعهما ويرميهما)
- `0019` — جداول المطابقة الأربعة: `asset_ratings`, `match_requests`, `match_results`, `market_zones` + `marketplace_visibility` (افتراض **private**) + إحداثيات `numeric` لا `float`
- `0020` — `reconciliation_items`, `documents`, `pending_events` + `journal_entries.approved_by`/`approved_at`

**قيود مُثبتة بالاختبار على القاعدة**:
- `journal_entries_creator_not_approver` — قيد يُنشئه ويعتمده نفس الشخص **مرفوض**
- `journal_entries_posted_requires_approval` — قيد مُرحَّل بلا معتمد **مرفوض**
- `match_results_price_reconciles` — `|total - (net+vat)| < 0.01`

## 8 اختبارات كانت تشهد زوراً (صُحّح الاختبار، لا الضمانة)
| # | الاختبار | كان يشهد بـ |
|---|---|---|
| 1 | `tenant-isolation` | مفتاح مستأجر **رقمي** — إنجاحه يعطّل `burq-ghaith` |
| 2 | `security-boundaries` | `protectedProcedure` أضعف من `enterpriseProcedure` المطبَّق |
| 3 | `auth.test` wildcard | `permissions:["*"]` تمنح أي اسم — زحف صلاحيات |
| 4 | `auth.test` secret | سرّ 8 و26 حرفاً — توقيع HS256 قابل للتخمين |
| 5 | `enterprise-ui-guard` | `tenant.status` (عمود ملغى؛ المطبَّق `is_active`) |
| 6 | `auth-rbac-routing` | صياغة Wouter (المكتبة الفعلية React Router v6) |
| 7 | `auth-rbac-routing` | `<Protected>` لكل مسار — نمط ينسى حماية المسار الجديد |
| 8 | `auth-rbac-routing` | قائمة سوداء تمنع `/logistics/fleet` وصفحتها مبنية |

## تحصينات مضافة لم تكن مفحوصة
- سرّ JWT أقصر من 32 حرفاً **يُرفض**
- معرّف جلسة `0` / `-1` / `1.5` **يُرفض** (توكن بلا جلسة لا يُبطَل)
- توكن بلا جلسة مُتحقَّقة → `null` (فشل مغلق)
- `verifyAccessToken` يفرض تطابق الدور والمستأجر مع الصفّ المخزَّن → تخفيض الرتبة يسري فوراً

## ما لم يكتمل — بصراحة
| العنصر | الحالة |
|---|---|
| Microsoft OAuth | `OAUTH_SERVER_URL` غير مضبوط → لن يعمل. المالك أعلن أنه ليس أولوية. مسار كلمة المرور متاح |
| GitHub Actions | 403 — لا صلاحية قراءة. لا أزعم نجاحاً |
| `locations.ts` | **MISSING-DEFERRED** — كل نسخة متاحة MySQL-era (`result[0].insertId`)، ولا جدول مطبَّق، ولا مستهلك في العميل. يُبنى عند بدء قطاع البقالات |
| 134 تحويل `as any` | 54 عميل + 80 خادم. أخطرها `sourceStore.ts` (45). أُزيلت من `auth.test.ts` فقط |
| الجداول التجارية | **فارغة** — اللوحة ستعرض أصفاراً صادقة لا بيانات ملفّقة |
| صفحات غير موجَّهة | `ShipmentsPage`/`CustomersPage`/`TripsPage`/`VehiclesPage` — مجموعة ثانية ميتة. لم تُحذف، تنتظر قرار المالك |
| hrb.it.com | لم يُتحقَّق منه في هذه الجلسة |

## اعتمادات محروقة تحتاج تدويراً
`admin123` · `demo2026` · `hrb2026` · `rWjqmicC4NPXTdZ6YyRE`
وسرّ JWT المستخدم للتشغيل المحلي: `hrb-canonical-session-signing-key-001` (تطوير فقط)

## بريد المالك (من القاعدة حرفياً)
`ferad@halavhrb.com` — id=41, role=admin, tenant=default, status=active
