# مهام من الكود الحالي

الفرع: `cursor/ten-code-tasks-e09c`
القاعدة: `hrb-phase3-orchestration` عند `a855816b3`
الحالة الابتدائية: لا مهمة منجزة قبل مخرج اختبارها.
ممنوع في هذا العمل: الدمج إلى الفرع الرئيسي، النشر، الأسرار، والمدفوعات.

## T01 — توحيد رقم الأصل واللوحة بين الإدخال وملف CSV

الكود الحالي يطبّع الرقم واللوحة داخل `parseAssetCsv` فقط. مسار `create` و`update` يمرر النص كما كُتب، فيُقبل `ast-001` بجانب `AST-001`.

القبول: `npx vitest run shared/operationalAssets.test.ts`

## T02 — رفض تحديث أصل لا يغيّر حقلاً

`update` يكتب سطراً في الحركة كلما تغير الموقع أو الحالة، لكنه ما زال ينفّذ `UPDATE` عندما لا يتغير شيء. المطلوب دالة تُرجع عدم التغيير قبل أي كتابة.

القبول: `npx vitest run shared/operationalAssets.test.ts`

## T03 — رؤوس عربية بأل التعريف وموقع بين علامتي اقتباس

رؤوس الملف المعتمدة هي `رقم,نوع,لوحة,حالة,موقع`. رأس `الرقم` يُرفض، والموقع الذي يحتوي فاصلة داخل اقتباس يجب أن يبقى حقلاً واحداً.

القبول: `npx vitest run shared/operationalAssets.test.ts`

## T04 — طي الأرقام العربية في رقم الأصل

`AST-٠٠١` لا يُعامل اليوم كـ `AST-001`، فيمر تكرار برقم مختلف شكلاً فقط.

القبول: `npx vitest run shared/operationalAssets.test.ts`

## T05 — بحث الخدمات المكتبية يطوي التاء المربوطة والألف المقصورة

`searchServices` يطوي الألف والتشكيل، ولا يطوي `ة/ه` ولا `ى/ي`، فبحث `رخصه` لا يجد «رخصة».

القبول: `npx vitest run shared/office-services.test.ts`

## T06 — قبول نوع الملف `image/jpg` للصورة

`attachmentCheck` يقبل `image/jpeg` ويرفض `image/jpg` الذي ترسله بعض المتصفحات للملف `.jpg` نفسه.

القبول: `npx vitest run shared/office-services.test.ts`

## T07 — كشف ترويسة Bearer ومفتاح خاص في نص الأمر

`containsCommandSecret` يرصد كلمة المرور ومفتاح `sk-`، ولا يرصد `Bearer` ولا كتلة `BEGIN PRIVATE KEY`. الاختبار يستخدم قيماً تركيبية فقط.

القبول: `npx vitest run shared/tenant-commands.test.ts`

## T08 — اعتماد القيد لا يكون قوياً إذا اعتمد منشئه قيده

`isStrongAccountingDecision` يعدّ القيد المرحّل قوياً بوجود معتمد، حتى لو طابق المعتمدُ المنشئَ. التعليق في الملف يشترط اعتماداً مستقلاً. لا يمس هذا مساراً للدفع.

القبول: `npx vitest run shared/accounting-decision-gates.test.ts`

## T09 — توجيه المستشار يتعرّف على سجل الأصول

`businessScope` يعرف المخزون والمستودع ولا يعرف «أصول»، رغم وجود سجل الأصول في الكود.

القبول: `npx vitest run shared/merchant-advisor-policy.test.ts`

## T10 — مرحلة التعليق لا تدّعي مزوداً خارجياً صامتاً

`VOICE_CAPTIONS` مزودها `EXTERNAL_VOICE` بينما `externalEffect` قيمة خاطئة. المزود الخارجي بلا أثر خارجي يُرفض، ومرحلة التعليق تُسمّى خانة داخلية.

القبول: `npx vitest run shared/content-production.test.ts`
