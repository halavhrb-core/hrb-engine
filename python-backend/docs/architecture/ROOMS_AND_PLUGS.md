# الغرف والفيشات — خريطة التجهيز النهائية (ROOMS_AND_PLUGS.md)

## حالة المشروع
- المرحلة: المرحلة 1 — البناء والتجهيز
- القسم: القسم 3 — التطوير والبناء
- النسبة: 35%

## المبادئ العامة
- النواة: واحدة. تتوسع بـ JSONB و service_catalog.
- الغرفة: وحدة تشغيلية. تفعل عند الحاجة عبر Service Activation Gate.
- الفيشة: جهاز أو خدمة خارجية. تربط بغرفتها عبر API.

## الغرف الأساسية
1. غرفة القيادة (Owner Command Center)
2. غرفة المحاسبة الذكية (Smart Accounting Room)
3. غرفة المخزون الذكي (Smart Inventory Room)
4. غرفة المصانع والمحلات المتخصصة (Factory & Specialty Stores Room)
5. غرفة المتاجر الإلكترونية (E-Commerce Room)
6. غرفة المزارع والمواسم والتخزين (Farm, Seasons & Cold Storage Room)
7. غرفة الأسطول والنقل (Fleet & Logistics Room)
8. غرفة النقل الوسيط والتمويل (Broker & Freight Financing Room)
9. غرفة المبيعات المتنقلة (Mobile Sales Room)
10. غرفة البقالات (Grocery Room)
11. غرفة قطع الغيار والتركيب (Spare Parts & Installation Room)
12. غرفة الجواهر والعطورات المستوردة (Jewelry & Imported Perfumes Room)

## الفيشات الذكية
1. GPS Tracking Plug
2. Camera Stream Plug
3. AI Vision & Voice Plug
4. ZATCA E-Invoicing Plug
5. Bank Feed Plug
6. Predictive Twin Plug
7. Internal Marketplace Plug
8. Revenue Leakage Radar Plug
9. Cold Storage Plug
10. Mobile Agent GPS Plug
11. Mobile POS Plug
12. Freight Financing Plug
13. Import Tracking Plug
14. Vendor Price Guard Plug
15. Cross-Branch Inventory Plug

## آلية المرونة
- JSONB Extended Data Container في كل جدول.
- service_catalog و service_data_loader.
- Service Activation Gate لتفعيل أي غرفة أو فيشة جديدة دون هدم النواة.
