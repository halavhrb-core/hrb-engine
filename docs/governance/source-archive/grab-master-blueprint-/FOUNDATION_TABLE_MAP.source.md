<!--
Source repository: halavhrb-core/grab-master-blueprint-
Source ref: main@9f9146deb010b20b204396d3fca0bbc57f75f09b
Source path: FOUNDATION_TABLE_MAP.md
Source blob SHA: f2023ef419836ebc5709e4ba720f638de26cbbce
Classification: PRESERVE_SOURCE
Do not edit this source snapshot; adopt changes in canonical governance documents.
-->

# FOUNDATION_TABLE_MAP.md

# خريطة جداول التأسيس لمنصة HRB Smart Business House SaaS

## 1. الغرض

هذا الملف يحدد خريطة الجداول التأسيسية لمنصة:

HRB Smart Business House SaaS

هذا الملف ليس SQL.

هذا الملف لا ينشئ قاعدة بيانات.

هذا الملف لا يحتوي على كود.

هذا الملف يحدد الجداول المنطقية المطلوبة لاحقاً قبل كتابة SQL.

الغرض هو ربط الدستور المعماري بالجداول المستقبلية دون تفعيل تقني الآن.

## 2. مصدر الحقيقة الأعلى

يعتمد هذا الملف على:

1. "MASTER_BLUEPRINT.md"
2. "FOUNDATION_ROADMAP.md"
3. "CORE_SCHEMA_CONTRACT.md"
4. "ACCESS_GOVERNANCE.md"
5. "COMPLIANCE_GATE.md"
6. "CHANGE_CONTROL.md"

المرجع الأعلى هو:

"MASTER_BLUEPRINT.md"

أي تعارض يحسم لصالح "MASTER_BLUEPRINT.md".

## 3. القواعد العامة للجداول

1. لا حذف نهائي للبيانات المالية.
2. لا خلط بين المستأجرين.
3. لا خلط بين الفروع.
4. لا قيد مالي نهائي من الذكاء الاصطناعي.
5. لا تفعيل دولة بدون Country Pack.
6. لا تكامل خارجي بدون Compliance Gate.
7. كل إجراء حساس يسجل في Audit Log.
8. كل وصول حساس يسجل في Data Access Logs.
9. كل جدول يجب أن يدعم المراجعة أو التتبع عند الحاجة.
10. كل بذرة مستقبلية تبقى معطلة حتى اعتماد المالك.

## 4. مجموعات الجداول

تنقسم الجداول إلى المجموعات التالية:

1. Platform Control Plane Tables
2. Tenant and Organization Tables
3. Identity and Access Tables
4. RBAC Tables
5. Document and Evidence Tables
6. Universal Retrospective Intake Tables
7. Accounting Core Tables
8. Inventory and Warehouse Tables
9. Commerce and Fulfillment Tables
10. Logistics and Fleet Tables
11. Cold Chain Tables
12. Maintenance and Remote Diagnostics Tables
13. Insurance Claims Tables
14. AI and Risk Tables
15. Audit and Data Access Tables
16. Compliance and Country Pack Tables
17. Connector and Plug Tables
18. Room and Module Tables
19. Backup and Recovery Tables
20. Change Control Tables
21. Reporting and Command Center Tables
22. Future Seeds Tables

## 5. Platform Control Plane Tables

### 5.1 platform_accounts

الغرض:

إدارة حسابات مالك المنصة والتحكم الأعلى.

يستخدم لاحقاً في:

1. إدارة الاشتراكات.
2. إدارة الباقات.
3. إدارة المستأجرين.
4. إدارة الخصائص.
5. تعطيل أو تفعيل الخصائص بعد الاعتماد.

### 5.2 platform_subscriptions

الغرض:

تسجيل اشتراكات العملاء في المنصة.

لا يتم تفعيل الدفع الحقيقي الآن.

### 5.3 platform_plans

الغرض:

تعريف الباقات المستقبلية.

أمثلة:

1. باقة أساسية.
2. باقة محاسبة.
3. باقة مخزون.
4. باقة لوجستية.
5. باقة صيانة.
6. باقة ذكاء متقدم.

### 5.4 platform_features

الغرض:

تعريف الخصائص المتاحة لكل باقة.

القاعدة:

أي خاصية حساسة تكون معطلة حتى اعتماد المالك.

### 5.5 platform_feature_flags

الغرض:

التحكم في تشغيل أو تعطيل الخصائص.

أمثلة خصائص معطلة الآن:

1. GPS حي.
2. بث حي.
3. كاميرات.
4. دفع حقيقي.
5. ZATCA حقيقي.
6. تدخل عن بعد.
7. تكامل حكومي.
8. تكامل بنكي.

### 5.6 tenant_routing_rules

الغرض:

توجيه المستأجرين داخل المنصة.

يدعم لاحقاً:

1. subdomain.
2. region.
3. country_pack.
4. isolation_level.
5. feature_set.

## 6. Tenant and Organization Tables

### 6.1 tenants

الغرض:

تسجيل كل مستأجر داخل المنصة.

القواعد:

1. كل بيانات المستأجر معزولة.
2. لا خلط بين مستأجر ومستأجر.
3. كل مستأجر يرتبط بخطة وباقة وبلد.

### 6.2 organizations

الغرض:

تسجيل الكيانات التجارية داخل المستأجر.

أمثلة:

1. شركة.
2. مؤسسة.
3. متجر.
4. مصنع.
5. مزرعة.
6. مكتب نقل.
7. ورشة.
8. مستودع.

### 6.3 branches

الغرض:

تسجيل الفروع والمواقع.

القواعد:

1. لا خلط بين فرع وفرع.
2. الصلاحيات قد تكون على مستوى الفرع.
3. التقارير قد تكون على مستوى الفرع.

### 6.4 business_units

الغرض:

تسجيل وحدات العمل الداخلية.

أمثلة:

1. المحاسبة.
2. المخزون.
3. النقل.
4. الصيانة.
5. التبريد.
6. المبيعات.
7. المشتريات.

## 7. Identity and Access Tables

### 7.1 users

الغرض:

تسجيل المستخدمين.

القواعد:

1. لا حسابات شخصية داخل التأسيس.
2. كل مستخدم يرتبط بمستأجر.
3. كل مستخدم يرتبط بصلاحيات واضحة.

### 7.2 user_profiles

الغرض:

تفاصيل المستخدم غير الحساسة.

### 7.3 user_sessions

الغرض:

تسجيل جلسات الدخول.

### 7.4 user_mfa_methods

الغرض:

تسجيل وسائل التحقق متعدد العوامل.

### 7.5 access_grants

الغرض:

منح وصول مؤقت ومقيد.

يستخدم مع:

1. مهندس صيانة.
2. مراقب شحنة.
3. عميل يتتبع شحنة.
4. مراجع خارجي.
5. شريك غرفة محددة.

القواعد:

1. وقت محدد.
2. نطاق محدد.
3. سبب محدد.
4. انتهاء تلقائي.
5. تسجيل كامل.

## 8. RBAC Tables

### 8.1 roles

الغرض:

تعريف الأدوار.

أمثلة:

1. مالك.
2. مدير.
3. محاسب.
4. كاشير.
5. مستودع.
6. سائق.
7. مهندس.
8. مراقب.
9. عميل خارجي مؤقت.

### 8.2 permissions

الغرض:

تعريف الصلاحيات.

### 8.3 role_permissions

الغرض:

ربط الأدوار بالصلاحيات.

### 8.4 user_roles

الغرض:

ربط المستخدمين بالأدوار.

### 8.5 permission_scopes

الغرض:

تحديد نطاق الصلاحية.

أمثلة:

1. مستأجر.
2. منظمة.
3. فرع.
4. غرفة.
5. مركبة.
6. رحلة.
7. تذكرة.
8. مستند.
9. قيد.
10. شحنة.

## 9. Document and Evidence Tables

### 9.1 documents

الغرض:

حفظ المستندات.

أنواع مستندات:

1. فاتورة.
2. عقد.
3. إيصال.
4. كشف حساب.
5. صورة.
6. PDF.
7. Excel.
8. محادثة نصية.
9. محادثة صوتية.
10. مستند شحنة.
11. مستند تأمين.

### 9.2 attachments

الغرض:

حفظ المرفقات المرتبطة بالمستندات.

### 9.3 evidence_links

الغرض:

ربط الأدلة بالعمليات.

أمثلة:

1. ربط فاتورة بقيد.
2. ربط صورة باستلام.
3. ربط حرارة بشحنة.
4. ربط تقرير مهندس بمطالبة تأمين.

### 9.4 evidence_scores

الغرض:

تقييم قوة الدليل.

القواعد:

1. لا يصدر حكم نهائي.
2. الدرجة تساعد المراجع.
3. القرار النهائي بشري.

### 9.5 review_cases

الغرض:

فتح حالات مراجعة.

تفتح عند:

1. مستند غير مفهوم.
2. تعارض بيانات.
3. فرق كمية.
4. حرارة غير مناسبة.
5. وصول غير معتاد.
6. خصم غير طبيعي.
7. تعارض مستند مع حركة فعلية.

### 9.6 exception_cases

الغرض:

تسجيل الحالات الاستثنائية.

## 10. Universal Retrospective Intake Tables

### 10.1 intake_batches

الغرض:

تسجيل دفعات الإدخال الأثري.

يدعم:

1. PDF.
2. Excel.
3. CSV.
4. صور.
5. صوت.
6. محادثات.
7. كشوف حساب.

### 10.2 intake_items

الغرض:

تسجيل كل عنصر داخل دفعة الإدخال.

### 10.3 extracted_entities

الغرض:

حفظ الكيانات المستخرجة من المستندات.

أمثلة:

1. عميل.
2. مورد.
3. مبلغ.
4. تاريخ.
5. ضريبة.
6. حساب بنكي.
7. صنف.
8. رقم فاتورة.

### 10.4 financial_timeline

الغرض:

بناء جدول زمني مالي حتى 3 سنوات سابقة.

### 10.5 retrospective_journal_suggestions

الغرض:

اقتراح قيود رجعية.

القواعد:

1. لا تعتمد آلياً.
2. تحتاج مراجعة.
3. تحتاج اعتماد.
4. تسجل في Audit Log.

## 11. Accounting Core Tables

### 11.1 accounts

الغرض:

شجرة الحسابات.

### 11.2 journal_entries

الغرض:

القيود المحاسبية.

القواعد:

1. لا حذف نهائي.
2. التعديل عبر قيد عكسي.
3. كل قيد له دليل أو سبب.

### 11.3 journal_entry_lines

الغرض:

تفاصيل القيد.

### 11.4 transactions

الغرض:

العمليات المالية.

### 11.5 invoices

الغرض:

الفواتير.

### 11.6 payments

الغرض:

المدفوعات.

لا دفع حقيقي الآن.

### 11.7 receipts

الغرض:

الإيصالات.

### 11.8 tax_settings

الغرض:

إعدادات الضريبة حسب Country Pack.

### 11.9 invoice_sequences

الغرض:

تسلسل الفواتير.

### 11.10 zatca_invoice_profiles

الغرض:

إعدادات زاتكا المستقبلية.

لا تفعيل حقيقي الآن.

## 12. Inventory and Warehouse Tables

### 12.1 inventory_items

الغرض:

الأصناف.

يجب أن تدعم لاحقاً:

1. نوع البضاعة.
2. شروط الحرارة.
3. قابلية التلف.
4. وحدة القياس.
5. الباركود.
6. التصنيف.
7. الربط بالقطاع.

### 12.2 inventory_movements

الغرض:

حركات المخزون.

### 12.3 warehouses

الغرض:

المستودعات.

### 12.4 stock_counts

الغرض:

الجرد.

### 12.5 delivery_verification_events

الغرض:

مطابقة التسليم.

مثال:

فاتورة 10 كراتين، استلام 8 كراتين.

النتيجة:

Review Case.

### 12.6 barcode_scans

الغرض:

قراءات الباركود.

## 13. Commerce and Fulfillment Tables

### 13.1 customers

الغرض:

العملاء.

### 13.2 suppliers

الغرض:

الموردون.

### 13.3 orders

الغرض:

الطلبات.

### 13.4 order_items

الغرض:

تفاصيل الطلب.

### 13.5 fulfillment_tasks

الغرض:

مهام التنفيذ.

### 13.6 split_fulfillment_tasks

الغرض:

التنفيذ المقسم من أكثر من مستودع.

### 13.7 direct_destination_tasks

الغرض:

التوصيل المباشر إلى وجهة العميل.

### 13.8 customer_portal_access

الغرض:

صلاحية عميل العميل لمتابعة شحنته أو طلبه فقط.

## 14. Logistics and Fleet Tables

### 14.1 vehicles

الغرض:

تسجيل المركبات.

تشمل:

1. دينات إيسوزو.
2. هايس تويوتا.
3. تريلات مرسيدس.
4. تريلات فولفو.
5. تريلات MAN.
6. تريلات صينية.
7. سيارات صينية عامة.
8. تويوتا.
9. هيونداي.
10. هوندا.
11. نيسان.
12. أي مركبة مستقبلية.

### 14.2 drivers

الغرض:

تسجيل السائقين.

### 14.3 driver_identity_records

الغرض:

الهوية الرقمية للسائق.

### 14.4 trips

الغرض:

الرحلات.

### 14.5 trip_events

الغرض:

أحداث الرحلة.

### 14.6 shipment_orders

الغرض:

طلبات الشحن.

### 14.7 shipment_tracking_tokens

الغرض:

رابط تتبع مؤقت ومعزول لعميل العميل.

### 14.8 freight_bids

الغرض:

العطاءات.

### 14.9 reverse_freight_exchange

الغرض:

بورصة الشحن العكسي والرجوع الفاضي.

### 14.10 logistics_pricing_index

الغرض:

مؤشر التسعير اللحظي.

### 14.11 logistics_alliance_members

الغرض:

شبكة التحالفات اللوجستية.

### 14.12 load_matching_cube

الغرض:

مطابقة الشاحنة مع الحمولة.

### 14.13 conditional_delivery_holds

الغرض:

قبضة التسليم المشروط.

## 15. Cold Chain Tables

### 15.1 cold_chain_profiles

الغرض:

تعريف شروط التبريد حسب نوع الحمولة.

أمثلة:

1. أدوية.
2. دجاج.
3. بيض.
4. خضار.
5. بطاطس.
6. بصل.
7. برسيم.
8. ذرة.
9. عطور.
10. بخور.
11. مواد حساسة.

### 15.2 temperature_logs

الغرض:

تسجيل قراءات الحرارة.

### 15.3 refrigerated_units

الغرض:

تسجيل الثلاجات المركبة على:

1. دينا.
2. تريلا.
3. هايس.
4. مستودع.
5. غرفة تبريد.

### 15.4 cold_chain_alerts

الغرض:

إنذارات الحرارة.

### 15.5 cold_chain_deviation_cases

الغرض:

حالات انحراف الحرارة.

### 15.6 cargo_condition_rules

الغرض:

ربط نوع البضاعة بشرط الحرارة.

القاعدة:

نوع البضاعة + شرط الحرارة + القراءة الحالية + مدة الانحراف = طبيعي أو إنذار أو Review Case.

## 16. Maintenance and Remote Diagnostics Tables

### 16.1 maintenance_tickets

الغرض:

تذاكر الصيانة.

### 16.2 maintenance_assignments

الغرض:

تعيين المهندس.

### 16.3 diagnostic_reports

الغرض:

تقارير التشخيص.

### 16.4 telemetry_events

الغرض:

الرصد الطبيعي.

يشمل:

1. سرعة.
2. موقع.
3. وقود.
4. حرارة.
5. توقف.
6. سلوك سائق.
7. حالة ثلاجة.

### 16.5 read_only_diagnostic_events

الغرض:

قراءة الأعطال عن بعد.

القواعد:

1. قراءة فقط.
2. لا برمجة.
3. لا إرسال أوامر.
4. لا تغيير كمبيوتر المركبة.

### 16.6 remote_healing_requests

الغرض:

طلبات التدخل العكسي المستقبلية.

القواعد:

1. معطلة حالياً.
2. تحتاج قناة رسمية.
3. تحتاج اعتماد المالك.
4. تحتاج Compliance Gate.
5. تسجل في Audit Log.

### 16.7 remote_healing_actions

الغرض:

أفعال التدخل العكسي المستقبلية.

لا تستخدم الآن.

### 16.8 field_guidance_sessions

الغرض:

جلسات توجيه السائق أو الفني ميدانياً.

### 16.9 parts_needed_predictions

الغرض:

توقع القطعة المطلوبة قبل خروج المهندس.

## 17. Insurance Claims Tables

### 17.1 insurance_policies

الغرض:

وثائق التأمين.

### 17.2 shipment_insurance_records

الغرض:

تأمين كل شحنة.

### 17.3 insurance_claims

الغرض:

مطالبات التأمين.

### 17.4 insurance_claim_evidence

الغرض:

أدلة المطالبة.

تشمل:

1. مسار الشاحنة.
2. الحرارة.
3. تقرير المهندس.
4. وقت الانحراف.
5. نوع الحمولة.
6. إثبات التسليم.
7. صور أو بث عند التفعيل.

### 17.5 incident_reports

الغرض:

تقارير الحوادث.

## 18. AI and Risk Tables

### 18.1 ai_suggestions

الغرض:

اقتراحات الذكاء الاصطناعي.

القواعد:

1. لا قرار نهائي.
2. لا اعتماد آلي.
3. لا اتهام آلي.

### 18.2 ai_confidence_scores

الغرض:

درجات الثقة.

### 18.3 risk_signals

الغرض:

إشارات الخطر.

### 18.4 risk_cases

الغرض:

حالات المخاطر.

### 18.5 revenue_leakage_cases

الغرض:

رادار التسرب المالي.

أمثلة:

1. فتح درج بلا فاتورة.
2. خصومات غير طبيعية.
3. توريد ناقص.
4. مرتجعات مشبوهة.
5. شحنة متأخرة بلا سبب.

### 18.6 cross_matching_results

الغرض:

نتائج المطابقة التقاطعية.

### 18.7 agentic_ai_tasks

الغرض:

مهام الذكاء الوكيلي المستقبلية.

معطلة حالياً.

## 19. Audit and Data Access Tables

### 19.1 audit_logs

الغرض:

سجل التدقيق.

كل إجراء حساس يسجل.

### 19.2 data_access_logs

الغرض:

سجل الوصول للبيانات الحساسة.

يشمل:

1. مستند مالي.
2. تسجيل صوتي.
3. بث حي عند التفعيل.
4. صورة.
5. بيانات شحنة.
6. بيانات مركبة.
7. تقرير تأمين.
8. ملف عميل.

### 19.3 security_events

الغرض:

الأحداث الأمنية.

### 19.4 approval_logs

الغرض:

سجل الاعتمادات.

## 20. Compliance and Country Pack Tables

### 20.1 country_packs

الغرض:

حزم الدول.

### 20.2 regulated_features

الغرض:

الخصائص المنظمة.

### 20.3 compliance_checks

الغرض:

فحوص الامتثال.

### 20.4 compliance_approvals

الغرض:

اعتمادات الامتثال.

### 20.5 regulated_feature_gates

الغرض:

بوابة الخصائص الحساسة.

أمثلة:

1. ZATCA.
2. دفع.
3. بنك.
4. حكومة.
5. تأمين.
6. بث.
7. GPS.
8. كاميرات.
9. تدخل عن بعد.

## 21. Connector and Plug Tables

### 21.1 connectors

الغرض:

تعريف الفيشات والتكاملات.

### 21.2 connector_credentials

الغرض:

مرجع بيانات الاعتماد.

لا تحفظ الأسرار داخل GitHub.

### 21.3 connector_events

الغرض:

أحداث الفيشات.

### 21.4 connector_failures

الغرض:

أعطال الفيشات.

### 21.5 plug_registry

الغرض:

سجل الفيشات.

أمثلة:

1. GPS.
2. OBD-II.
3. J1939.
4. FMS.
5. ثلاجات.
6. كاميرا ميدانية.
7. API شركة أم.
8. تأمين.
9. دفع.
10. ZATCA.

## 22. Room and Module Tables

### 22.1 rooms

الغرض:

تسجيل الغرف.

### 22.2 room_templates

الغرض:

قوالب الغرف.

### 22.3 room_instances

الغرض:

نسخ الغرف لكل مستأجر أو منظمة.

### 22.4 room_status

الغرض:

حالة الغرفة.

أمثلة:

1. داخلية.
2. خارجية عبر فيشة.
3. فارغة مجهزة.
4. معطلة.
5. تحت الصيانة.

### 22.5 room_cloning_jobs

الغرض:

استنساخ الغرف مستقبلاً.

### 22.6 data_sync_jobs

الغرض:

مزامنة بيانات الغرف.

### 22.7 room_partner_access

الغرض:

وصول شريك أو مستثمر إلى غرفة واحدة فقط.

## 23. Backup and Recovery Tables

### 23.1 backup_jobs

الغرض:

مهام النسخ الاحتياطي.

### 23.2 backup_snapshots

الغرض:

لقطات النسخ.

### 23.3 recovery_tests

الغرض:

اختبارات التعافي.

### 23.4 failover_events

الغرض:

أحداث الانتقال لخادم بديل.

الأهداف:

1. RPO = 5 دقائق.
2. RTO = 15 دقيقة.

## 24. Change Control Tables

### 24.1 change_requests

الغرض:

طلبات التغيير.

### 24.2 change_approvals

الغرض:

اعتمادات التغيير.

### 24.3 schema_change_proposals

الغرض:

اقتراحات تغيير المخطط.

### 24.4 ai_draft_changes

الغرض:

مسودات الذكاء الاصطناعي للتغيير.

القواعد:

1. لا تعتمد آلياً.
2. تحتاج مراجعة.
3. تحتاج موافقة المالك.

### 24.5 infrastructure_change_logs

الغرض:

سجلات تغييرات البنية التحتية.

## 25. Reporting and Command Center Tables

### 25.1 reports

الغرض:

التقارير.

### 25.2 report_runs

الغرض:

تشغيل التقارير.

### 25.3 report_exports

الغرض:

تصدير التقارير.

### 25.4 sovereign_command_center_widgets

الغرض:

لوحات مركز القيادة السيادي.

### 25.5 confidence_dashboard_metrics

الغرض:

مقاييس لوحة الثقة.

### 25.6 owner_alerts

الغرض:

تنبيهات المالك.

## 26. Future Seeds Tables

هذه الجداول مستقبلية.

لا يتم تفعيلها الآن.

### 26.1 live_stream_sessions

الغرض:

جلسات البث الحي المستقبلية.

### 26.2 ar_guidance_sessions

الغرض:

جلسات الواقع المعزز المستقبلية.

### 26.3 media_capture_events

الغرض:

أحداث التقاط الوسائط.

### 26.4 vehicle_remote_command_requests

الغرض:

طلبات أوامر المركبات المستقبلية.

### 26.5 vehicle_remote_command_results

الغرض:

نتائج أوامر المركبات المستقبلية.

### 26.6 shadow_mode_events

الغرض:

أحداث التعلم التظليلي.

### 26.7 hot_swap_events

الغرض:

أحداث الإحلال السلس.

### 26.8 reverse_fallback_events

الغرض:

أحداث التعافي العكسي.

## 27. ما لا يتم إنشاؤه الآن

لا يتم الآن:

1. إنشاء SQL.
2. إنشاء قاعدة بيانات.
3. إنشاء جداول فعلية.
4. إنشاء مفاتيح API.
5. تشغيل GPS حي.
6. تشغيل بث حي.
7. تشغيل كاميرات.
8. تشغيل دفع.
9. تشغيل ZATCA.
10. تشغيل تدخل عن بعد.
11. تشغيل تكامل حكومي.
12. تشغيل تكامل بنكي.

## 28. قاعدة الاتساق

كل جدول لاحق يجب أن يجيب على:

1. لأي مستأجر يتبع؟
2. لأي فرع يتبع؟
3. من يراه؟
4. من يعدله؟
5. من يعتمده؟
6. هل يحتاج Audit Log؟
7. هل يحتاج Data Access Log؟
8. هل يحتاج Compliance Gate؟
9. هل هو مالي؟
10. هل هو حساس؟
11. هل هو مستقبلي معطل؟
12. هل يتعارض مع MASTER_BLUEPRINT.md؟

## 29. القاعدة النهائية

هذه الخريطة تأسيسية فقط.

لا تكتب SQL الآن.

لا تنشئ قاعدة بيانات الآن.

لا تفعل أي تكامل الآن.

لا تفعل أي خاصية حساسة الآن.

كل بناء لاحق يجب أن يمر عبر:

1. MASTER_BLUEPRINT.md
2. CORE_SCHEMA_CONTRACT.md
3. ACCESS_GOVERNANCE.md
4. COMPLIANCE_GATE.md
5. CHANGE_CONTROL.md

انتهى.
