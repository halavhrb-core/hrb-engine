-- Optional, manually reviewed PostgreSQL catalog registration only.
-- No subscription is activated. Existing catalog definitions are preserved.
INSERT INTO service_catalog (service_key, name_ar, name_en, required_permission)
VALUES
  ('integration.business.office.export', 'تصدير عدد مسودات الحملات الخاصة بالمستخدم', 'Export own prepared campaign count', 'integrations'),
  ('integration.business.office.import', 'استقبال عدد مسودات الحملات الخاصة بالمستخدم', 'Import own prepared campaign count', 'integrations'),
  ('integration.business.ledger.export', 'تصدير عدد فواتير الشحن غير المسددة', 'Export unpaid shipment invoice count', 'integrations'),
  ('integration.business.ledger.import', 'استقبال عدد فواتير الشحن غير المسددة', 'Import unpaid shipment invoice count', 'integrations'),
  ('integration.farm.ledger.export', 'تصدير عدد الحقول النشطة', 'Export active field count', 'integrations'),
  ('integration.farm.ledger.import', 'استقبال عدد الحقول النشطة', 'Import active field count', 'integrations'),
  ('integration.ledger.farm.export', 'تصدير عدد القيود الزراعية المرحّلة', 'Export posted farm entry count', 'integrations'),
  ('integration.ledger.farm.import', 'استقبال عدد القيود الزراعية المرحّلة', 'Import posted farm entry count', 'integrations'),
  ('integration.house.sawti.export', 'تصدير عدد التسجيلات المنزلية المصرح بها', 'Export consented home recording count', 'integrations'),
  ('integration.house.sawti.import', 'استقبال عدد التسجيلات المنزلية المصرح بها', 'Import consented home recording count', 'integrations'),
  ('integration.sawti.house.export', 'تصدير عدد التفريغات المنزلية المكتملة', 'Export completed home transcription count', 'integrations'),
  ('integration.sawti.house.import', 'استقبال عدد التفريغات المنزلية المكتملة', 'Import completed home transcription count', 'integrations')
ON CONFLICT (service_key) DO NOTHING;
