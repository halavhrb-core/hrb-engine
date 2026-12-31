// Owner development inventory. Never import this module into customer catalogs.
// A release requires a reviewed implementation and verification; no UI toggle can publish it.
export const DEVELOPMENT_SERVICES = [
  {
    "id": "madar-stores",
    "moduleKey": "madar_stores",
    "labelAr": "متاجر مَدار",
    "priority": "P0",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "نقاط البيع والمخزون والمحاسبة وصلاحيات المنشأة وفروعها",
    "acceptance": "متجر مستقل لكل تاجر دون اشتراط ربط خارجي. اختبار عزل الطلبات وتزامن مخزون المتجر والكاشير ومنع تكرار الفواتير ومراجعة تكلفة الشحن الداخلي والدولي قبل التأكيد."
  },
  {
    "id": "madar-stores-neighborhood",
    "moduleKey": "madar_stores",
    "parentId": "madar-stores",
    "labelAr": "سوق الحي",
    "priority": "P0",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "كتالوج متاجر مَدار وطلبات الفروع وخيارات الاستلام والتوصيل المحلي",
    "acceptance": "يختار العميل المدينة والحي دون إلزامه بمشاركة الموقع، ويرى المحلات المنشورة التي تخدمه ويطلب من المتجر مباشرة. اختبار حجب العناوين الخاصة وعزل السلال والطلبات."
  },
  {
    "id": "preventive-maintenance",
    "labelAr": "الصيانة الوقائية وأوامر العمل",
    "priority": "P1",
    "status": "READY_INTERNAL",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "server/routers/maintenance.ts @ 1c4e21c4e",
    "acceptance": "تخضع جاهزية التشغيل لاتصال المخطط؛ اختبارات دورة العمل وعزل المؤسسات ومنع التكرار مطلوبة قبل النشر"
  },
  {
    "id": "capability-01",
    "labelAr": "إصلاح نقل الذكاء إلى n8n",
    "priority": "P0",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "aiProviderAdapter",
    "acceptance": "طلب معتمد يرجع answer صحيحًا، يسجل زمنه وفشله، ولا ينفذ أدوات"
  },
  {
    "id": "capability-02",
    "labelAr": "نقل تعليمات النظام والسياق وعقد النتيجة",
    "priority": "P0",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "aiProviderAdapter",
    "acceptance": "اختبار نقل السياق ومراجع المصادر وعدم اختلاط المستأجرين؛ نتيجة توافق schema"
  },
  {
    "id": "capability-03",
    "labelAr": "جاهزية المستشار عند بدء التشغيل",
    "priority": "P0",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "tenantAdvisor",
    "acceptance": "بدء بارد يختبر الاتصال ويجيب من مصدر معتمد أو يرجع فشلًا صريحًا"
  },
  {
    "id": "capability-04",
    "labelAr": "إثبات خدمة الذكاء من الطلب إلى العرض",
    "priority": "P0",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "aiBusinessServices",
    "acceptance": "عينة صناعية لمستأجر اختبار تنتج مسودة وتحفظها وتعرضها مع أثر تدقيق"
  },
  {
    "id": "capability-05",
    "labelAr": "إرسال الأعمال المعتمدة بتتبع مستديم",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "aiBusinessServices",
    "acceptance": "queue/worker بإيصال وجهة وإعادة محاولة ومنع إرسال مكرر وإلغاء"
  },
  {
    "id": "capability-06",
    "labelAr": "إرسال الحملات البريدية",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "email-campaign",
    "acceptance": "موصل قناة مُختبر، موافقات واشتراكات وإيصالات؛ قد يستخدم API بدل SMTP"
  },
  {
    "id": "capability-07",
    "labelAr": "نشر المنشورات على القنوات",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "social-media-publishing",
    "acceptance": "نشر لحساب اختبار بعد اعتماد، معرف منشور وحالة فشل قابلة للاسترداد"
  },
  {
    "id": "capability-08",
    "labelAr": "إنتاج ملف صورة نهائي",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "image-creative",
    "acceptance": "صورة قابلة للتحميل مع صلاحية وتكلفة ومصدر وتخزين"
  },
  {
    "id": "capability-09",
    "labelAr": "إنتاج ملف فيديو نهائي",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "video-creative",
    "acceptance": "فيديو قابل للتشغيل مع مراجعة وإيصال إنتاج وتكلفة"
  },
  {
    "id": "capability-10",
    "labelAr": "نشر صفحات ومواقع الأعمال",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "landing-page/business-website",
    "acceptance": "موقع معاينة ثم نشر معتمد بعناوين وإصدار وإمكانية رجوع"
  },
  {
    "id": "capability-11",
    "labelAr": "تأهيل العملاء ومتابعة الفرص",
    "priority": "P1",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "customers/lead-generation",
    "acceptance": "عينة فرص موثقة، درجة مفسرة، مراحل وتحويل دون تكرار"
  },
  {
    "id": "capability-12",
    "labelAr": "تحويل الطلب إلى أمر بيع",
    "priority": "P1",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "sales_orders",
    "acceptance": "طلب صناعي ينشئ أمرًا واحدًا مع تحقق السعر والمخزون والصلاحية"
  },
  {
    "id": "capability-13",
    "labelAr": "حل محادثات خدمة العملاء",
    "priority": "P1",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "supportBridge/sourceStore",
    "acceptance": "إجابة مسندة ثم حل أو تصعيد مع قياس معدل الحل وخطأ المعرفة"
  },
  {
    "id": "capability-14",
    "labelAr": "تصنيف الطلبات والتصعيد حسب SLA",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "supportBridge",
    "acceptance": "حالات صناعية توجه للطرف الصحيح وتتصعد عند المهلة"
  },
  {
    "id": "capability-15",
    "labelAr": "التقاط فاتورة كاملة ومراجعتها",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "accounting/smartCapture",
    "acceptance": "PDF متعدد الصفحات يستخرج حقولًا موثقة وثقة، يراجع، يمنع التكرار ويقترح قيدًا"
  },
  {
    "id": "capability-16",
    "labelAr": "موازنات وتوقع سيولة",
    "priority": "P1",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "accounting",
    "acceptance": "سيناريو بإصدار ومصدر تاريخي وقياس خطأ وانحراف"
  },
  {
    "id": "capability-17",
    "labelAr": "تسوية كشف بنك",
    "priority": "P1",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "accounting/BankAccounts",
    "acceptance": "مطابقة كشف صناعي وقيود مع فروق واعتماد وإمكانية عكس"
  },
  {
    "id": "capability-18",
    "labelAr": "مقارنة عروض الموردين الموثقة",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "retailPurchaseWorkflow/supplier-price-search",
    "acceptance": "ثلاثة عروض بمصدر وتاريخ، مقارنة وسعر إجمالي وقرار معتمد"
  },
  {
    "id": "capability-19",
    "labelAr": "استكمال مسير الرواتب والسياسات",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "hr / Payroll / chartOfAccounts",
    "acceptance": "سجل الرواتب الأساسية موجود؛ يلزم احتساب المستحقات والاستقطاعات والترحيل باعتماد وبيانات اختبار"
  },
  {
    "id": "capability-20",
    "labelAr": "فرز مرشحي الوظائف",
    "priority": "P2",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "hr",
    "acceptance": "معايير وظيفة معلنة، درجة مفسرة ومراجعة بشرية"
  },
  {
    "id": "capability-21",
    "labelAr": "وصفات الإنتاج والاستهلاك والتكلفة",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "manufacturing",
    "acceptance": "دفعة صناعية تخصم مواد بعد اعتماد وتوازن المخزون وتفسر الانحراف"
  },
  {
    "id": "capability-22",
    "labelAr": "توليد برامج ديناميكي من وصف",
    "priority": "P3",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "dynamicCapabilityKernel / automation-design",
    "acceptance": "نواة الرموز والإجراءات موجودة؛ توليد البرامج يتطلب معاينة وعزلًا واختبارات وموافقة قبل النشر"
  },
  {
    "id": "capability-23",
    "labelAr": "صيانة تنبؤية وأوامر أعطال",
    "priority": "P0",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "maintenance.ts @ 1c4e21c4e / source-bound-agents",
    "acceptance": "الصيانة الوقائية مستقلة ومتصلة للمالك؛ يلزم إثبات وكيل تنبؤ من بيانات حساسات وتاريخ أعطال وقياس الدقة"
  },
  {
    "id": "capability-24",
    "labelAr": "ربط أسطول بالتيليماتكس",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "vehicles",
    "acceptance": "رسالة جهاز اختبار، رحلة وموقع وصلاحيات وتنبيه موثق"
  },
  {
    "id": "capability-25",
    "labelAr": "سجل أصول وإهلاك",
    "priority": "P2",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "FixedAssets/accounting",
    "acceptance": "أصل صناعي بإضافة وإهلاك واستبعاد وقيد معتمد دون تكرار"
  },
  {
    "id": "capability-26",
    "labelAr": "تحليل كاميرات زمني وبحث مرئي",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "smartEdge/retailVisualControl",
    "acceptance": "مقطع اختبار بحدث وبصمة ودليل زمني وتنبيه؛ ضبط دقة وموافقة المصدر"
  },
  {
    "id": "capability-27",
    "labelAr": "تحليل BIM وتقدم البناء من الصور",
    "priority": "P3",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "projects",
    "acceptance": "مخطط وصورة صناعيان ينتجان تقدمًا ومخاطر مع مرجع قابل للمراجعة"
  },
  {
    "id": "capability-28",
    "labelAr": "توزيع مهام وتبعيات ذكي",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "projects",
    "acceptance": "اقتراح جدول يراعي موارد وتبعيات ثم اعتماد؛ لا يكتب تلقائيًا"
  },
  {
    "id": "capability-29",
    "labelAr": "بحث دلالي ومعرفة بموصلات",
    "priority": "P2",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "sourceBoundAgents/sourceStore",
    "acceptance": "استرجاع دلالي بإذن المصدر وإجابـة بمراجع واختبار عزل المستأجر"
  },
  {
    "id": "capability-30",
    "labelAr": "منشئ تطبيق بيانات من وصف",
    "priority": "P3",
    "status": "PLANNED",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "routers/tenantAdvisor",
    "acceptance": "مخطط وواجهات معاينة وصلاحيات واختبارات قبل نشر إصدار"
  },
  {
    "id": "capability-31",
    "labelAr": "مزامنة التكاملات لا مجرد تحقق هوية",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "integrations",
    "acceptance": "مزامنة صناعية مع watermark ومنع تكرار وقياس تأخر وإيصالات"
  },
  {
    "id": "capability-32",
    "labelAr": "تغطية التكلفة ومصدر القرار والأثر",
    "priority": "P1",
    "status": "INCOMPLETE",
    "customerVisible": false,
    "customerExecutable": false,
    "reuse": "decisionPulse/aiBusinessServices",
    "acceptance": "كل مهمة تسجل مستأجرًا ومصدرًا وموافقة وتكلفة وأثرًا؛ اختبار حدود الصرف"
  }
] as const;
export function getDevelopmentService(id: string) {
  return DEVELOPMENT_SERVICES.find(service => service.id === id);
}
