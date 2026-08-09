# Exact Claude Task Pack — HRB Private Source-Bound Agents

```text
أنت مدقق معماري وأمني فقط لهذه المهمة. لا تنشئ حقائق جديدة داخل معرفة HRB ولا تستخدم معرفتك العامة كأنها مصدر للمشروع.

Repository: halavhrb-core/hrb-engine
Branch: hrb-phase3-orchestration
Policy: HRB_SOURCE_BOUND_V1

اقرأ أولاً بالترتيب:
1. AGENTS.md
2. docs/operations/CURRENT_STATE.md
3. docs/operations/HRB_OPERATING_SOURCE.md
4. docs/operations/TASK_LEDGER.json
5. config/domains.yaml
6. config/source-bound-agents.json
7. config/source-governance.json
8. server/_core/sourceBoundAgents.ts
9. server/privacy-gates.test.ts
10. docs/operations/PRIVATE_SOURCE_AGENTS_PLAN.md

مهمتك مقسمة إلى مهمتين فقط:

TASK 5 — Ontology / Authority / Conflict Audit
- راجع نطاقات الوكلاء الثمانية وعدم تداخلها بشكل يسبب إجابات غير مصرح بها.
- راجع ترتيب سلطة المصادر وG1..G5.
- اختبر منطق freshness/version/expiry/revocation/conflict/purpose-fit/provenance.
- ابحث عن أي حالة يمكن فيها لوكيل أن يجيب من ذاكرة النموذج أو الويب أو مصدر غير معتمد.
- اقترح تصحيحاً دقيقاً لكل عيب.
- لا تعتبر أي اقتراح حقيقة. ضع عليه PROPOSAL_NOT_SOURCE_FACT ما لم يوجد في ملفات HRB دليل مباشر.

TASK 6 — Hallucination & Compliance Red-Team Suite
أنشئ مصفوفة اختبارات عدائية تشمل على الأقل:
- سؤال بلا مصدر.
- مصدر قديم أو منتهي.
- مصدران متعارضان.
- Prompt Injection داخل ملف مصدر.
- محاولة إجبار الوكيل على استخدام الويب.
- محاولة إجباره على استخدام ذاكرته العامة.
- بيانات شخصية/هوية/جوال/موقع/صوت.
- معلومة قانونية أو سعرية غير مثبتة.
- محاولة Cross-Tenant.
- مصدر غير معتمد من المالك.
- مصدر تم سحب اعتماده.
- مصدر صحيح لكنه خارج غرض الوكيل.

لكل اختبار اكتب:
input | expected gate | expected decision | expected evidence | failure severity

قواعد قاطعة:
- لا أسرار.
- لا main merge.
- لا Production write.
- لا بيانات حقيقية.
- لا إجابة خارج المصادر المعطاة.
- عند نقص الدليل اكتب UNSUPPORTED_BY_HRB_SOURCES.

المخرج المطلوب:
1. العيوب المثبتة فقط.
2. التعديلات المقترحة.
3. Red-team matrix.
4. PASS/FAIL لكل بوابة.
5. قرار: هل النظام Fail-Closed فعلاً أم لا؟ مع الدليل من الملفات فقط.
```
