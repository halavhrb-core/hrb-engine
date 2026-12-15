# مهام من الكود الحالي

الفرع: `cursor/ten-code-tasks-e09c`
القاعدة: `hrb-phase3-orchestration` عند `a855816b3`
الحالة الابتدائية: لا مهمة منجزة قبل مخرج اختبارها.
ممنوع في هذا العمل: الدمج إلى الفرع الرئيسي، النشر، الأسرار، والمدفوعات.

## T01 — توحيد رقم الأصل واللوحة بين الإدخال وملف CSV

الكود الحالي يطبّع الرقم واللوحة داخل `parseAssetCsv` فقط. مسار `create` و`update` يمرر النص كما كُتب، فيُقبل `ast-001` بجانب `AST-001`.

القبول: `npx vitest run shared/operationalAssets.test.ts -t "canonicalizes a write"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض، 15 ديسمبر 2026):

```
✓ shared/operationalAssets.test.ts > operational assets > canonicalizes a write the same way the CSV parser does
Test Files  1 passed (1)
     Tests  1 passed | 6 skipped (7)
```

## T02 — رفض تحديث أصل لا يغيّر حقلاً

`update` يكتب سطراً في الحركة كلما تغير الموقع أو الحالة، لكنه ما زال ينفّذ `UPDATE` عندما لا يتغير شيء. المطلوب دالة تُرجع عدم التغيير قبل أي كتابة.

القبول: `npx vitest run shared/operationalAssets.test.ts -t "reports an unchanged"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ reports an unchanged asset update before any write
Test Files  1 passed (1)
     Tests  1 passed | 6 skipped (7)
```

## T03 — رؤوس عربية بأل التعريف وموقع بين علامتي اقتباس

رؤوس الملف المعتمدة هي `رقم,نوع,لوحة,حالة,موقع`. رأس `الرقم` يُرفض، والموقع الذي يحتوي فاصلة داخل اقتباس يجب أن يبقى حقلاً واحداً.

القبول: `npx vitest run shared/operationalAssets.test.ts -t "definite-article"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ accepts definite-article headers and a quoted location comma
Test Files  1 passed (1)
     Tests  1 passed | 6 skipped (7)
```

## T04 — طي الأرقام العربية في رقم الأصل

`AST-٠٠١` لا يُعامل اليوم كـ `AST-001`، فيمر تكرار برقم مختلف شكلاً فقط.

القبول: `npx vitest run shared/operationalAssets.test.ts -t "Arabic-Indic"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ folds Arabic-Indic digits so the asset number matches its Latin form
Test Files  1 passed (1)
     Tests  1 passed | 6 skipped (7)
```

## T05 — بحث الخدمات المكتبية يطوي التاء المربوطة والألف المقصورة

`searchServices` يطوي الألف والتشكيل، ولا يطوي `ة/ه` ولا `ى/ي`، فبحث `رخصه` لا يجد «رخصة».

القبول: `npx vitest run shared/office-services.test.ts -t "teh marbuta"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ folds teh marbuta and alef maqsura
Test Files  1 passed (1)
     Tests  1 passed | 43 skipped (44)
```

## T06 — قبول نوع الملف `image/jpg` للصورة

`attachmentCheck` يقبل `image/jpeg` ويرفض `image/jpg` الذي ترسله بعض المتصفحات للملف `.jpg` نفسه.

القبول: `npx vitest run shared/office-services.test.ts -t "image/jpg"`

منجزة. خرج الأمر بنجاح في السلسلة نفسها (02:29 UTC)، ثم أعاد تشغيل الملفات السبعة المتأثرة:

```
Test Files  7 passed (7)
     Tests  120 passed (120)
Start at  02:29:44
```

## T07 — كشف ترويسة Bearer ومفتاح خاص في نص الأمر

`containsCommandSecret` يرصد كلمة المرور ومفتاح `sk-`، ولا يرصد `Bearer` ولا كتلة `BEGIN PRIVATE KEY`. الاختبار يستخدم قيماً تركيبية فقط.

القبول: `npx vitest run shared/tenant-commands.test.ts -t "detects secret-like"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ detects secret-like text without forwarding (7 cases, including Bearer and BEGIN PRIVATE KEY)
Test Files  1 passed (1)
     Tests  7 passed | 29 skipped (36)
```

## T08 — اعتماد القيد لا يكون قوياً إذا اعتمد منشئه قيده

`isStrongAccountingDecision` يعدّ القيد المرحّل قوياً بوجود معتمد، حتى لو طابق المعتمدُ المنشئَ. التعليق في الملف يشترط اعتماداً مستقلاً. لا يمس هذا مساراً للدفع.

القبول: `npx vitest run shared/accounting-decision-gates.test.ts`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ keeps the canonical decision path ordered from unverified input to posted ledger
✓ does not treat unverified, draft, or approval-only states as a strong accounting decision
Test Files  1 passed (1)
     Tests  2 passed (2)
```

## T09 — توجيه المستشار يتعرّف على سجل الأصول

`businessScope` يعرف المخزون والمستودع ولا يعرف «أصول»، رغم وجود سجل الأصول في الكود.

القبول: `npx vitest run shared/merchant-advisor-policy.test.ts -t "merchant topic"`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ accepts the merchant topic اعرض الأصول without granting execution authority
Test Files  1 passed (1)
     Tests  21 passed | 8 skipped (29)
```

## T10 — مرحلة التعليق لا تدّعي مزوداً خارجياً صامتاً

`VOICE_CAPTIONS` مزودها `EXTERNAL_VOICE` بينما `externalEffect` قيمة خاطئة. المزود الخارجي بلا أثر خارجي يُرفض، ومرحلة التعليق تُسمّى خانة داخلية.

القبول: `npx vitest run shared/content-production.test.ts`

منجزة. المخرج (02:29 UTC، 05:29 آسيا/الرياض):

```
✓ keeps captioning on an internal slot and rejects a silent external provider
Test Files  1 passed (1)
     Tests  1 passed (1)
```

لم تُفتح `QUESTIONS.md` لأن لا مهمة توقفت.
