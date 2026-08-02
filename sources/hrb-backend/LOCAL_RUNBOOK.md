# LOCAL_RUNBOOK.md

# دليل التشغيل المحلي = Local Runbook

## 1. الغرض = Purpose

هذا الملف يوضح طريقة تشغيل Backend محلياً لاحقاً.

لا يعني هذا تفعيل إنتاج.

لا يعني هذا تفعيل خدمات خارجية.

لا يعني هذا تفعيل ZATCA أو دفع أو GPS أو كاميرات.

## 2. المتطلبات = Requirements

- Python = بايثون
- PostgreSQL = قاعدة البيانات
- Docker = تشغيل محلي بالحاويات
- FastAPI = إطار الواجهة الخلفية

## 3. تشغيل قاعدة البيانات = Start Database

```bash
docker compose up -d postgres
