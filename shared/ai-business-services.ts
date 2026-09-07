export const AI_SERVICE_ACTION_MODES = ["OPINION", "PROPOSE", "PREPARE", "EXECUTE"] as const;
export type AiServiceActionMode = (typeof AI_SERVICE_ACTION_MODES)[number];

export const AI_SERVICE_IDS = [
  "market-area-study",
  "customer-study",
  "market-competition-study",
  "dead-stock-recovery",
  "supplier-price-search",
  "customer-acquisition",
  "growth-plan",
  "landing-page",
  "email-campaign",
  "brand-identity",
  "marketing-campaign",
  "ad-creative",
  "image-creative",
  "video-creative",
  "product-assortment",
  "technology-improvement",
] as const;
export type AiBusinessServiceId = (typeof AI_SERVICE_IDS)[number];

export type AiServiceCategory =
  | "MARKET_INTELLIGENCE"
  | "GROWTH_CUSTOMERS"
  | "MARKETING_CONTENT"
  | "BRAND_MEDIA"
  | "SUPPLY_OPTIMIZATION"
  | "TECHNOLOGY_IMPROVEMENT";

export type AiServiceExecutionPolicy =
  | "READ_ONLY_ANALYSIS"
  | "INTERNAL_ARTIFACT"
  | "APPROVAL_GATED_EXTERNAL_EFFECT";

export interface AiBusinessServiceDefinition {
  id: AiBusinessServiceId;
  labelAr: string;
  descriptionAr: string;
  category: AiServiceCategory;
  executionPolicy: AiServiceExecutionPolicy;
}

export const AI_BUSINESS_SERVICES: readonly AiBusinessServiceDefinition[] = [
  { id: "market-area-study", labelAr: "دراسة الحي والمنطقة", descriptionAr: "تحليل المنطقة والطلب والفرص والعوامل المؤثرة على النشاط.", category: "MARKET_INTELLIGENCE", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "customer-study", labelAr: "دراسة العميل", descriptionAr: "فهم شرائح العملاء والاحتياج وسلوك الشراء والفرص القابلة للاستهداف.", category: "MARKET_INTELLIGENCE", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "market-competition-study", labelAr: "دراسة السوق والمنافسين", descriptionAr: "مقارنة السوق والمنافسة والأسعار والفرص والمخاطر دون افتراض حقائق غير مثبتة.", category: "MARKET_INTELLIGENCE", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "dead-stock-recovery", labelAr: "معالجة البضاعة الراكدة", descriptionAr: "اقتراح تسعير وحزم وتصريف ونقل مخزون بناءً على البيانات المتاحة.", category: "SUPPLY_OPTIMIZATION", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "supplier-price-search", labelAr: "بحث الأسعار والموردين البدلاء", descriptionAr: "إعداد مقارنة للبدائل والأسعار وشروط التوريد والقرار المقترح.", category: "SUPPLY_OPTIMIZATION", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "customer-acquisition", labelAr: "كسب عملاء جدد", descriptionAr: "تحديد الشرائح والقنوات والعرض وخطة الوصول والقياس.", category: "GROWTH_CUSTOMERS", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "growth-plan", labelAr: "خطة تطوير وانتشار", descriptionAr: "خطة عملية لتطوير النشاط والتوسع وزيادة الحضور والطلب.", category: "GROWTH_CUSTOMERS", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "landing-page", labelAr: "صفحة هبوط", descriptionAr: "تجهيز بنية ونصوص وعرض صفحة هبوط قابلة للتسليم؛ النشر الخارجي يحتاج اعتماداً.", category: "MARKETING_CONTENT", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT" },
  { id: "email-campaign", labelAr: "حملة بريدية", descriptionAr: "تجهيز الرسائل والشرائح والتوقيت؛ الإرسال الخارجي يحتاج اعتماداً.", category: "MARKETING_CONTENT", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT" },
  { id: "brand-identity", labelAr: "هوية العلامة", descriptionAr: "تجهيز اتجاه الهوية والرسائل والقواعد الإبداعية كأصل داخلي قابل للمراجعة.", category: "BRAND_MEDIA", executionPolicy: "INTERNAL_ARTIFACT" },
  { id: "marketing-campaign", labelAr: "حملة تسويقية", descriptionAr: "تجهيز العرض والجمهور والقنوات والمواد والقياس؛ الإطلاق والإنفاق يحتاجان اعتماداً.", category: "MARKETING_CONTENT", executionPolicy: "APPROVAL_GATED_EXTERNAL_EFFECT" },
  { id: "ad-creative", labelAr: "إعلانات تسويقية", descriptionAr: "إنتاج فكرة الإعلان والنصوص والنسخ المناسبة للقنوات كمواد داخلية.", category: "MARKETING_CONTENT", executionPolicy: "INTERNAL_ARTIFACT" },
  { id: "image-creative", labelAr: "صور تسويقية", descriptionAr: "إعداد مواصفات ونسخ وموجهات إنتاج الصور ضمن هوية النشاط.", category: "BRAND_MEDIA", executionPolicy: "INTERNAL_ARTIFACT" },
  { id: "video-creative", labelAr: "فيديوهات تسويقية", descriptionAr: "إعداد الفكرة والسيناريو واللقطات والنصوص وخطة الإنتاج.", category: "BRAND_MEDIA", executionPolicy: "INTERNAL_ARTIFACT" },
  { id: "product-assortment", labelAr: "تطوير تشكيلة البضاعة", descriptionAr: "اقتراح ما يزيد أو ينقص أو يتبدل في التشكيلة وفق البيانات والسوق.", category: "SUPPLY_OPTIMIZATION", executionPolicy: "READ_ONLY_ANALYSIS" },
  { id: "technology-improvement", labelAr: "تطوير التقنية والعمل", descriptionAr: "اقتراح تحسينات تقنية وتشغيلية وأتمتة تقلل الجهد وترفع الأداء.", category: "TECHNOLOGY_IMPROVEMENT", executionPolicy: "READ_ONLY_ANALYSIS" },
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
} as const;
