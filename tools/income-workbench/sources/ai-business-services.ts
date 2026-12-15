export const AI_SERVICE_ACTION_MODES = ["OPINION", "PROPOSE", "PREPARE", "EXECUTE"] as const;
export type AiServiceActionMode = (typeof AI_SERVICE_ACTION_MODES)[number];

export const AI_SERVICE_IDS = [
  "market-area-study",
  "customer-study",
  "market-competition-study",
  "feasibility-study",
  "expansion-feasibility",
  "dead-stock-recovery",
  "supplier-price-search",
  "pricing-benchmark",
  "customer-acquisition",
  "customer-retention",
  "lead-generation",
  "growth-plan",
  "customer-account-setup",
  "landing-page",
  "business-website",
  "email-campaign",
  "brand-identity",
  "marketing-campaign",
  "article-content",
  "ad-creative",
  "content-calendar",
  "social-media-management",
  "social-media-publishing",
  "image-creative",
  "video-creative",
  "seo-local-presence",
  "product-assortment",
  "technology-improvement",
  "automation-design",
  "augmented-reality-experience",
  "virtual-reality-showroom",
  "influencer-partnership-discovery",
  "media-buying-plan",
  "geo-campaign",
  "reputation-management",
  "customer-survey",
  "sales-script",
] as const;
export type AiBusinessServiceId = (typeof AI_SERVICE_IDS)[number];

export type AiServiceCategory =
  | "MARKET_INTELLIGENCE"
  | "GROWTH_CUSTOMERS"
  | "MARKETING_CONTENT"
  | "BRAND_MEDIA"
  | "SUPPLY_OPTIMIZATION"
  | "TECHNOLOGY_IMPROVEMENT"
  | "DIGITAL_PRESENCE"
  | "IMMERSIVE_EXPERIENCE";

export type AiServiceTier = "BASIC" | "ADVANCED" | "ADD_ON";

export type AiServiceExecutionPolicy =
  | "READ_ONLY_ANALYSIS"
  | "INTERNAL_ARTIFACT"
  | "APPROVAL_GATED_EXTERNAL_EFFECT";

export interface AiServiceInputField {
  key: string;
  labelAr: string;
  placeholderAr: string;
  required: boolean;
}

export interface AiBusinessServiceDefinition {
  id: AiBusinessServiceId;
  labelAr: string;
  descriptionAr: string;
  category: AiServiceCategory;
  tier: AiServiceTier;
  executionPolicy: AiServiceExecutionPolicy;
  inputFields: readonly AiServiceInputField[];
}

const LOCATION_FIELDS: readonly AiServiceInputField[] = [
  { key: "business_type", labelAr: "نوع النشاط", placeholderAr: "مثال: سوبرماركت، قطع غيار، لوجستيات", required: true },
  { key: "target_location", labelAr: "الحي أو المدينة أو المنطقة", placeholderAr: "حدد الموقع المراد دراسته", required: true },
  { key: "current_position", labelAr: "الوضع الحالي", placeholderAr: "الفروع الحالية، المبيعات أو الملاحظات المؤكدة", required: false },
];

const MARKETING_FIELDS: readonly AiServiceInputField[] = [
  { key: "offer", labelAr: "الخدمة أو العرض", placeholderAr: "ما الذي تريد تسويقه؟", required: true },
  { key: "target_audience", labelAr: "الجمهور المستهدف", placeholderAr: "من تريد الوصول إليه؟", required: true },
  { key: "budget", labelAr: "الميزانية", placeholderAr: "ميزانية تقريبية إن وجدت", required: false },
  { key: "channels", labelAr: "القنوات", placeholderAr: "Google, Meta, TikTok, Email أو غيرها", required: false },
];

const CONTENT_FIELDS: readonly AiServiceInputField[] = [
  { key: "brand_context", labelAr: "سياق العلامة", placeholderAr: "النشاط، الرسالة، الهوية الحالية", required: true },
  { key: "objective", labelAr: "هدف المادة", placeholderAr: "بيع، تعريف، إطلاق، إعادة استهداف...", required: true },
  { key: "target_audience", labelAr: "الجمهور", placeholderAr: "الفئة المقصودة", required: false },
];

const CUSTOMER_FIELDS: readonly AiServiceInputField[] = [
  { key: "customer_segment", labelAr: "شريحة العميل", placeholderAr: "من هو العميل أو الشريحة؟", required: true },
  { key: "business_goal", labelAr: "الهدف التجاري", placeholderAr: "اكتساب، احتفاظ، استرجاع، زيادة سلة...", required: true },
  { key: "available_data", labelAr: "البيانات المتاحة", placeholderAr: "مبيعات، تفاعل، CRM أو ملاحظات مؤكدة", required: false },
];

export const AI_BUSINESS_SERVICES: readonly AiBusinessServiceDefinition[] = [
  { id: "market-area-study", labelAr: "دراسة الحي والمنطقة", descriptionAr: "تحليل المنطقة والطلب والفرص والعوامل المؤثرة على النشاط من المصادر المتاحة.", category: "MARKET_INTELLIGENCE", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "customer-study", labelAr: "دراسة العميل", descriptionAr: "فهم شرائح العملاء والاحتياج وسلوك الشراء والفرص القابلة للاستهداف.", category: "MARKET_INTELLIGENCE", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: CUSTOMER_FIELDS },
  { id: "market-competition-study", labelAr: "دراسة السوق والمنافسين", descriptionAr: "مقارنة السوق والمنافسة والأسعار والفرص والمخاطر دون اختراع بيانات غير مثبتة.", category: "MARKET_INTELLIGENCE", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "feasibility-study", labelAr: "دراسة جدوى تشغيلية أولية", descriptionAr: "تجميع فرضيات المشروع والتكاليف والطلب والمخاطر ومؤشرات القرار في دراسة أولية قابلة للمراجعة.", category: "MARKET_INTELLIGENCE", tier: "ADVANCED", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "expansion-feasibility", labelAr: "دراسة جدوى التوسع", descriptionAr: "تحليل التوسع لفرع أو منطقة أو قناة جديدة وربط القرار بالطلب والقدرة التشغيلية والمخاطر.", category: "MARKET_INTELLIGENCE", tier: "ADVANCED", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "dead-stock-recovery", labelAr: "معالجة البضاعة الراكدة", descriptionAr: "اقتراح تسعير وحزم وتصريف ونقل مخزون بناءً على البيانات الفعلية المتاحة.", category: "SUPPLY_OPTIMIZATION", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: [{ key: "stock_data", labelAr: "بيانات الراكد", placeholderAr: "الأصناف، الكميات، العمر، التكلفة، آخر حركة", required: true }, { key: "margin_floor", labelAr: "حد الهامش", placeholderAr: "أقل هامش مقبول إن وجد", required: false }] },
  { id: "supplier-price-search", labelAr: "بحث الأسعار والموردين البدلاء", descriptionAr: "إعداد مقارنة للبدائل والأسعار وشروط التوريد والقرار المقترح من مصادر موثقة.", category: "SUPPLY_OPTIMIZATION", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: [{ key: "required_items", labelAr: "المواد المطلوبة", placeholderAr: "الأصناف والمواصفات والكميات", required: true }, { key: "delivery_location", labelAr: "مكان التسليم", placeholderAr: "المدينة أو المنطقة", required: false }] },
  { id: "pricing-benchmark", labelAr: "مقارنة الأسعار", descriptionAr: "مقارنة أسعار السوق والمنافسين والموردين وتقديم نطاقات وقرارات تسعير قابلة للتدقيق.", category: "MARKET_INTELLIGENCE", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: [{ key: "products_services", labelAr: "المنتجات أو الخدمات", placeholderAr: "حدد ما تريد مقارنة سعره", required: true }, { key: "target_market", labelAr: "السوق المستهدف", placeholderAr: "المدينة أو القناة أو الفئة", required: false }] },
  { id: "customer-acquisition", labelAr: "كسب عملاء جدد", descriptionAr: "تحديد الشرائح والقنوات والعرض وخطة الوصول والقياس.", category: "GROWTH_CUSTOMERS", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: CUSTOMER_FIELDS },
  { id: "customer-retention", labelAr: "الاحتفاظ واسترجاع العملاء", descriptionAr: "تحليل أسباب التراجع وتجهيز خطط الاحتفاظ والاسترجاع والولاء.", category: "GROWTH_CUSTOMERS", tier: "ADVANCED", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: CUSTOMER_FIELDS },
  { id: "lead-generation", labelAr: "خطة توليد العملاء المحتملين", descriptionAr: "بناء قنوات ومصادر وعروض ونظام متابعة لزيادة العملاء المحتملين المؤهلين.", category: "GROWTH_CUSTOMERS", tier: "ADVANCED", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: CUSTOMER_FIELDS },
  { id: "growth-plan", labelAr: "خطة تطوير وانتشار", descriptionAr: "خطة عملية لتطوير النشاط والتوسع وزيادة الحضور والطلب والقدرة التشغيلية.", category: "GROWTH_CUSTOMERS", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "customer-account-setup", labelAr: "تهيئة حساب عميل", descriptionAr: "تجهيز بيانات إنشاء أو تهيئة حساب العميل وخطوات التفعيل؛ الإنشاء الفعلي يمر عبر صلاحيات واعتماد المنصة.", category: "GROWTH_CUSTOMERS", tier: "ADVANCED", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: [{ key: "customer_name", labelAr: "اسم العميل أو المنشأة", placeholderAr: "الاسم المعتمد", required: true }, { key: "contact_channel", labelAr: "قناة التواصل", placeholderAr: "بريد أو جوال معتمد", required: true }, { key: "requested_services", labelAr: "الخدمات المطلوبة", placeholderAr: "الحزمة أو الوحدات المطلوب تفعيلها", required: true }] },
  { id: "landing-page", labelAr: "صفحة هبوط", descriptionAr: "تجهيز بنية ونصوص وعرض صفحة هبوط قابلة للتسليم؛ النشر الخارجي يحتاج اعتماداً.", category: "DIGITAL_PRESENCE", tier: "ADVANCED", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: MARKETING_FIELDS },
  { id: "business-website", labelAr: "موقع أعمال", descriptionAr: "تجهيز هيكل ومحتوى ومتطلبات موقع أعمال؛ إنشاء أو نشر الموقع على خدمة خارجية يمر عبر الاعتماد.", category: "DIGITAL_PRESENCE", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: CONTENT_FIELDS },
  { id: "email-campaign", labelAr: "حملة بريدية", descriptionAr: "تجهيز الرسائل والشرائح والتوقيت والقياس؛ الإرسال الخارجي يحتاج اعتماداً.", category: "MARKETING_CONTENT", tier: "ADVANCED", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: MARKETING_FIELDS },
  { id: "brand-identity", labelAr: "هوية العلامة", descriptionAr: "تجهيز اتجاه الهوية والرسائل ونبرة الخطاب والقواعد الإبداعية كأصل داخلي قابل للمراجعة.", category: "BRAND_MEDIA", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CONTENT_FIELDS },
  { id: "marketing-campaign", labelAr: "حملة تسويقية", descriptionAr: "تجهيز العرض والجمهور والقنوات والمواد والقياس؛ الإطلاق والإنفاق يحتاجان اعتماداً.", category: "MARKETING_CONTENT", tier: "ADVANCED", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: MARKETING_FIELDS },
  { id: "article-content", labelAr: "كتابة المقالات", descriptionAr: "إنتاج مقال كامل كمسودة محفوظة قابلة للمراجعة من حقائق النشاط المعتمدة.", category: "MARKETING_CONTENT", tier: "BASIC", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CONTENT_FIELDS },
  { id: "ad-creative", labelAr: "إعلان تسويقي", descriptionAr: "إنتاج الفكرة والنصوص والنسخ والمقاسات المطلوبة للقنوات كمواد داخلية جاهزة للمراجعة.", category: "MARKETING_CONTENT", tier: "BASIC", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CONTENT_FIELDS },
  { id: "content-calendar", labelAr: "تقويم محتوى ونشر", descriptionAr: "بناء خطة محتوى يومية أو أسبوعية أو شهرية حسب القنوات والأهداف والمواسم.", category: "MARKETING_CONTENT", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: MARKETING_FIELDS },
  { id: "social-media-management", labelAr: "إدارة السوشل ميديا", descriptionAr: "تجهيز استراتيجية القنوات والأعمدة التحريرية وجدول المحتوى والردود والقياس.", category: "MARKETING_CONTENT", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: MARKETING_FIELDS },
  { id: "social-media-publishing", labelAr: "نشر السوشل ميديا", descriptionAr: "تجهيز منشورات وجدولة نشرها؛ أي نشر فعلي إلى حساب خارجي يحتاج اتصال القناة واعتماداً مناسباً.", category: "MARKETING_CONTENT", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: MARKETING_FIELDS },
  { id: "image-creative", labelAr: "صور تسويقية", descriptionAr: "إعداد مواصفات ومحتوى وموجهات إنتاج الصور ضمن هوية النشاط، وتسليمها لمسار توليد الصور عند توفره.", category: "BRAND_MEDIA", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CONTENT_FIELDS },
  { id: "video-creative", labelAr: "فيديوهات تسويقية", descriptionAr: "إعداد الفكرة والسيناريو واللقطات والنصوص وخطة الإنتاج والتوزيع.", category: "BRAND_MEDIA", tier: "ADD_ON", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CONTENT_FIELDS },
  { id: "seo-local-presence", labelAr: "الظهور المحلي ومحركات البحث", descriptionAr: "تحسين الظهور المحلي والكلمات والصفحات والمحتوى وهيكلة الحضور الرقمي.", category: "DIGITAL_PRESENCE", tier: "ADVANCED", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: LOCATION_FIELDS },
  { id: "product-assortment", labelAr: "تطوير تشكيلة البضاعة", descriptionAr: "اقتراح ما يزيد أو ينقص أو يتبدل في التشكيلة وفق البيانات والسوق والهامش.", category: "SUPPLY_OPTIMIZATION", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: [{ key: "assortment_data", labelAr: "بيانات التشكيلة", placeholderAr: "الأصناف والمبيعات والهامش والحركة", required: true }, { key: "business_goal", labelAr: "الهدف", placeholderAr: "زيادة الدوران، الهامش، التغطية...", required: false }] },
  { id: "technology-improvement", labelAr: "تطوير التقنية والعمل", descriptionAr: "اقتراح تحسينات تقنية وتشغيلية وأتمتة تقلل الجهد وترفع الأداء.", category: "TECHNOLOGY_IMPROVEMENT", tier: "BASIC", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: [{ key: "current_process", labelAr: "العمل الحالي", placeholderAr: "صف العملية أو النظام المستخدم الآن", required: true }, { key: "pain_points", labelAr: "المشكلات", placeholderAr: "التأخير، التكرار، الأخطاء، التكلفة...", required: false }] },
  { id: "automation-design", labelAr: "تصميم أتمتة للعمل", descriptionAr: "تحويل عملية متكررة إلى خطوات وأحداث وقواعد وموافقات قابلة للتنفيذ داخل HRB/n8n.", category: "TECHNOLOGY_IMPROVEMENT", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: [{ key: "process", labelAr: "العملية", placeholderAr: "صف العمل المتكرر المراد أتمتته", required: true }, { key: "approval_limits", labelAr: "حدود الموافقة", placeholderAr: "ما الذي ينفذ تلقائياً وما الذي يحتاج اعتماداً؟", required: false }] },
  { id: "augmented-reality-experience", labelAr: "تجربة واقع معزز AR", descriptionAr: "تجهيز فكرة وتجربة ومحتوى ومتطلبات واقع معزز للمنتج أو الموقع أو الحملة؛ النشر الخارجي يحتاج اعتماداً.", category: "IMMERSIVE_EXPERIENCE", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: CONTENT_FIELDS },
  { id: "virtual-reality-showroom", labelAr: "معرض واقع افتراضي VR", descriptionAr: "تجهيز تصور وتجربة ومحتوى ومتطلبات معرض أو تجربة افتراضية للمشروع أو المنتجات.", category: "IMMERSIVE_EXPERIENCE", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: CONTENT_FIELDS },
  { id: "influencer-partnership-discovery", labelAr: "بحث المؤثرين والشراكات", descriptionAr: "تحديد معايير البحث والبدائل ونموذج التقييم وخطة التواصل؛ لا يفترض أسماء أو بيانات غير موثقة.", category: "GROWTH_CUSTOMERS", tier: "ADD_ON", executionPolicy: "READ_ONLY_ANALYSIS", inputFields: MARKETING_FIELDS },
  { id: "media-buying-plan", labelAr: "خطة شراء إعلامي وإعلاني", descriptionAr: "توزيع الميزانية والقنوات والأهداف والقياس؛ أي إنفاق أو إطلاق فعلي يبقى خلف اعتماد.", category: "MARKETING_CONTENT", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: MARKETING_FIELDS },
  { id: "geo-campaign", labelAr: "حملة جغرافية محلية", descriptionAr: "تصميم حملة موجهة حسب أحياء ومدن ونطاقات جغرافية وربطها بعرض وقياس واضح.", category: "MARKETING_CONTENT", tier: "ADD_ON", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT", inputFields: LOCATION_FIELDS },
  { id: "reputation-management", labelAr: "إدارة السمعة والحضور", descriptionAr: "تحليل قنوات السمعة وتجهيز سياسات الاستجابة والتحسين والمتابعة دون نشر تلقائي غير معتمد.", category: "DIGITAL_PRESENCE", tier: "ADVANCED", executionPolicy: "INTERNAL_ARTIFACT", inputFields: [{ key: "channels", labelAr: "قنوات السمعة", placeholderAr: "Google Maps، سوشل ميديا، منصات تقييم...", required: true }, { key: "current_issues", labelAr: "المشكلات الحالية", placeholderAr: "ملاحظات أو تقييمات أو نقاط ضعف مؤكدة", required: false }] },
  { id: "customer-survey", labelAr: "استبيان العملاء", descriptionAr: "تصميم استبيان قصير وعملي لقياس الرضا والاحتياج والأسباب والفرص.", category: "GROWTH_CUSTOMERS", tier: "BASIC", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CUSTOMER_FIELDS },
  { id: "sales-script", labelAr: "سيناريو بيع ومتابعة", descriptionAr: "تجهيز نصوص اتصال ورسائل ومتابعة تناسب المنتج والشريحة والمرحلة البيعية.", category: "GROWTH_CUSTOMERS", tier: "BASIC", executionPolicy: "INTERNAL_ARTIFACT", inputFields: CUSTOMER_FIELDS },
] as const;

export function getAiBusinessService(id: AiBusinessServiceId): AiBusinessServiceDefinition {
  const service = AI_BUSINESS_SERVICES.find((item) => item.id === id);
  if (!service) throw new Error("AI_BUSINESS_SERVICE_NOT_FOUND");
  return service;
}

export const AI_CUSTOMER_EXPERIENCE_POLICY = {
  surface: "SERVICE_ACTION_ONLY",
  conversationalChat: false,
  providerIdentityVisible: false,
  insufficientContextBehavior: "REQUIRED_FIELDS_RESULT",
  dynamicServiceCatalog: true,
  serviceTiers: ["BASIC", "ADVANCED", "ADD_ON"] as const,
} as const;
