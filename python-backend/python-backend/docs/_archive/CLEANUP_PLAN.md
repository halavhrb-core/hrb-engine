# CLEANUP_PLAN.md

# خطة التنظيف = Cleanup Plan

## 1. Purpose = الغرض

هذا الملف يسجل الملفات أو المجلدات الخاطئة التي يجب حذفها لاحقاً.

لا نحذف الآن إذا كان الحذف غير واضح من الجوال.

## 2. Wrong Paths = المسارات الخاطئة

احذف لاحقاً إن كانت موجودة:

- `__init__.py` في جذر المستودع
- `config.py` في جذر المستودع
- `app/app`
- `ملفي`
- `ملفي2`
- أي ملف زائد غير مذكور في Sprint 1 Checklist

## 3. Correct Paths = المسارات الصحيحة

يجب أن تبقى:

- `app`
- `database`
- `scripts`
- `README.md`
- `requirements.txt`
- `.env.example`
- `.gitignore`
- `.dockerignore`
- `Dockerfile`
- `docker-compose.yml`
- `run.sh`
- `LOCAL_RUNBOOK.md`
- `API_ENDPOINTS.md`
- `SPRINT_1_CHECKLIST.md`
- `SPRINT_1_STATUS.md`
- `TEST_PLAN.md`
- `SPRINT_1_IMPLEMENTATION_SUMMARY.md`

## 4. Rule = القاعدة

لا تحذف أي ملف قبل التأكد من مساره.

لا تحذف ملفات داخل `app` الصحيحة.

لا تحذف ملفات داخل `scripts` الصحيحة.

لا تحذف ملف Migration.

## 5. End = انتهى

انتهى.
