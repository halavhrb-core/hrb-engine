# HRB Recovery Single Source

## الغرض

هذا المستودع هو **المصدر الكنسي الوحيد** لمنصة HRB. يعتمد النقل إلى أي خادم بديل أو بيئة تطوير على Git commit محدد، وحزمة استرداد مولدة منه، وملفات بيئة محمية خارج Git. لا توجد نسخة تشغيلية أخرى تُعامل كمرجع أعلى من الفرع `hrb-phase3-orchestration`.

> لا تُرفع أي قيمة من `.env` أو `DATABASE_URL` أو مفاتيح OAuth أو مفاتيح خرائط أو كلمات مرور أو نسخ بيانات العملاء إلى GitHub أو إلى حزمة الاسترداد.

## المسار الخطي

```text
1. preflight
2. check (TypeScript)
3. test (عزل/صلاحيات/تكامل)
4. build
5. readiness contract
6. backup (اختياري، خارج Git)
7. restore-test (اختياري، Disposable فقط)
8. bundle (بدون أسرار أو بيانات)
9. deploy-canonical-safe (خادم معتمد فقط)
10. live verification + rollback عند الفشل
```

نقطة الدخول الوحيدة للمسار المحلي هي:

```bash
bash scripts/hrb-linear-recovery.sh verify
```

| الإجراء | الأمر | النتيجة المتوقعة | حدود السلامة |
|---|---|---|---|
| فحص المصدر | `preflight` | SHA وBranch وملفات القوالب | لا اتصال خارجي ولا أسرار |
| التحقق الخطي | `verify` | فحص النوع والاختبارات والبناء | لا نشر ولا قاعدة إنتاج |
| نسخة قاعدة | `backup <dir>` | dump + SHA-256 | يحتاج رابط قاعدة صريح، والملف خارج Git |
| استعادة اختبار | `restore-test <dump> hrb_restore_*` | عدد الجداول في DB disposable | يرفض أي اسم غير disposable |
| فحص جاهزية | `readiness` | عقد القراءة فقط | لا سجلات أعمال ولا كتابة |
| حزمة نقل | `bundle <dir>` | tar.gz + SHA-256 | يحذف ملفات البيئة الفعلية وبيانات الإنتاج |

## هيكل الملف الموحد

```text
hrb-canonical/
├── client/                        # واجهة React واحدة
├── server/                        # Express + tRPC + حراس العزل
├── shared/                        # عقود وخرائط صلاحيات مشتركة
├── drizzle/                       # مخطط وترحيلات إضافية فقط
├── scripts/
│   ├── hrb-linear-recovery.sh     # نقطة الدخول الخطية الوحيدة
│   ├── deploy-canonical-safe.sh   # النشر المحروس على خادم معتمد
│   ├── hrb705-readonly-readiness.sh
│   ├── hrb-backup-postgres.sh
│   └── hrb-restore-postgres-disposable.sh
├── docs/operations/
│   ├── RECOVERY_SINGLE_SOURCE.md
│   ├── TRANSFER_PACKAGE.md
│   └── N8N_PLATFORM_PLAN.md
├── .env.example                   # قالب فقط، بلا قيم حية
└── package.json
```

## النقل إلى بيئة جديدة

يُستنسخ المستودع من GitHub عند SHA محدد، ثم تُستعاد الأسرار من مدير أسرار البيئة الجديدة فقط. بعد ذلك يُشغّل المسار الخطي محليًا، وتُجرّب قاعدة بيانات قابلة للتصرف قبل أي deployment. لا يُنسخ مجلد `node_modules` أو `dist` أو أرشيفات Git أو أي ملف بيئة فعلي؛ كلها مشتقات أو بيانات حساسة وليست مصدرًا كنونيًا.

## حالة البيانات المتاحة محليًا

بيئة العمل تحتوي قواعد اختبار ومحاكاة محلية فقط، وحزمة أرشيف مصادر قديمة وحزم مشروع تاريخية تم تسجيل بصماتها في سجل الاسترداد. لا يوجد إثبات في هذه البيئة على نسخة قاعدة إنتاج HRB705؛ لذلك لا تدعي حزمة الاسترداد احتواء بيانات الإنتاج.

## GitHub وManus وCodex

كل بيئة تستخدم نفس الشجرة ونفس entry point. GitHub هو مصدر commits؛ Manus ينفذ الفحص/التحليل من الشجرة نفسها؛ Codex يمكنه تشغيل `scripts/hrb-linear-recovery.sh preflight` و`verify` دون أسرار. أما النشر إلى أي خادم، فلا يتم إلا من `deploy-canonical-safe.sh` بعد تمرير SHA المتوقع وفحص البيئة الحية.
