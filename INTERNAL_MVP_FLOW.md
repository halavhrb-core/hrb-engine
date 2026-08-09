INTERNAL_MVP_FLOW.md

التدفق الداخلي الأولي = Internal MVP Flow

1. Purpose = الغرض

هذا الملف يوضح أول تدفق عمل داخلي في "hrb-backend".

لا إنتاج.
لا بيانات حقيقية.
لا تكامل خارجي.

2. Flow = التدفق

التدفق الحالي:

1. إنشاء مستأجر = Create Tenant
2. إنشاء منظمة = Create Organization
3. إنشاء فرع = Create Branch
4. إنشاء مستخدم = Create User
5. تسجيل دخول = Login
6. رفع مستند = Upload Document
7. تصنيف مستند = Classify Document
8. فتح مراجعة عند الحاجة = Open Review Case
9. استخراج مبدئي = Basic Extraction
10. إنشاء موافقة = Create Approval
11. اعتماد أو رفض = Approve or Reject
12. تسجيل التدقيق = Audit Log

3. Current Rules = القواعد الحالية

- كل عملية حساسة تسجل في Audit Log.
- أي PDF أو صورة أو نوع غير معروف يفتح Review Case.
- الاستخراج الحالي مبدئي فقط.
- لا OCR الآن.
- لا AI نهائي الآن.
- لا اعتماد آلي نهائي.
- كل قرار حساس يحتاج اعتماد بشري.

4. End = انتهى

انتهى.
