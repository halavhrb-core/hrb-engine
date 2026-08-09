TEST_PLAN.md

خطة الاختبار = Test Plan

1. Purpose = الغرض

اختبار Sprint 1 للـ Backend داخلياً فقط.

لا إنتاج.
لا بيانات حقيقية.
لا تكامل خارجي.

2. Test Scope = نطاق الاختبار

يشمل:

1. "Structure Check" = فحص الهيكل
2. "Import Check" = فحص الاستيراد
3. "Migration Check" = فحص قاعدة البيانات
4. "Owner Seed" = إنشاء المالك الأولي
5. "Health Check" = فحص الصحة
6. "Smoke Test" = فحص سريع
7. "Login Test" = اختبار تسجيل الدخول
8. "Upload Document Test" = اختبار رفع مستند
9. "Extract Document Test" = اختبار استخراج مستند
10. "Approval Decision Test" = اختبار قرار الموافقة

3. Commands = الأوامر

python -m scripts.structure_check
python -m scripts.import_check
python -m scripts.apply_migration
python -m scripts.seed_owner
python -m scripts.bootstrap_local
python -m scripts.smoke_check

4. Run API = تشغيل API

bash run.sh

أو:

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

5. Health = الصحة

GET /health

النتيجة المطلوبة:

status = ok

6. Smoke = الفحص السريع

GET /smoke

النتيجة المطلوبة:

status = ok

7. Login = تسجيل الدخول

POST /api/v1/auth/login

النتيجة المطلوبة:

access_token
token_type = bearer

8. Upload Document = رفع مستند

POST /api/v1/documents/upload

النتيجة المطلوبة:

1. حفظ الملف محلياً.
2. إنشاء سجل في "documents".
3. تصنيف نوع الملف.
4. فتح "review_case" إذا كان PDF أو صورة أو غير معروف.
5. تسجيل العملية في "audit_logs".

9. Extract Document = استخراج مستند

POST /api/v1/documents/{document_id}/extract

النتيجة المطلوبة:

1. إنشاء سجل في "document_extractions".
2. عدم استخدام OCR.
3. عدم استخدام AI.
4. فتح Review Case إذا كانت الثقة منخفضة.
5. تسجيل العملية في Audit Log.

10. Approval Decision = قرار الموافقة

POST /api/v1/approvals/decision

النتيجة المطلوبة:

1. قبول "approved" أو "rejected" فقط.
2. تحديث حالة الموافقة.
3. تسجيل من اعتمد.
4. تسجيل وقت القرار.
5. إنشاء Audit Log.

11. Disabled Tests = اختبارات ممنوعة الآن

لا نختبر:

- الدفع
- زاتكا
- البنوك
- التأمين
- GPS
- الكاميرات
- البث الحي
- الواقع المعزز
- التكاملات الخارجية
- قرارات AI نهائية

12. Success Condition = شرط النجاح

ينجح Sprint 1 عند تحقق:

1. جميع الملفات الأساسية موجودة.
2. الاستيراد يعمل.
3. قاعدة البيانات تقبل Migration.
4. المالك الأولي ينشأ.
5. "/health" يعمل.
6. "/smoke" يعمل.
7. تسجيل الدخول يرجع Token.
8. رفع المستند يعمل.
9. استخراج المستند الأولي يعمل.
10. قرار الموافقة يعمل.
11. لا أسرار داخل GitHub.
12. لا بيانات حقيقية.

13. End = انتهى

انتهى.
