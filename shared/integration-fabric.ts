import { z } from "zod";
import { connectionIdSchema } from "./connection-setup";
import type { ModuleCode } from "./enterprise-modules";

/** HRB Dual-Path Integration Fabric. A path choice never proves a live adapter. */
export const SERVICE_IDS = ["accounting", "commerce", "communications", "vision", "fleet"] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];
export type ExecutionPath = "LINK_EXISTING" | "HRB_NATIVE" | "HYBRID";
export type FabricState = "available" | "configured" | "connected" | "syncing" | "healthy" | "degraded" | "action_required" | "blocked";
export interface FabricService {
  id: ServiceId; titleAr: string; descriptionAr: string;
  nativePath: string; nativeLabelAr: string; nativeLimitAr: string;
  module: ModuleCode; permission: string; providerIds: readonly string[];
  canonicalEntities: readonly string[]; canonicalEvent: string;
}
export const FABRIC_SERVICES: readonly FabricService[] = [
  { id:"accounting", titleAr:"المحاسبة", descriptionAr:"احتفظ بنظامك أو ابدأ دفترك ومبيعاتك ومشترياتك داخل HRB.",
    nativePath:"/accounting", nativeLabelAr:"فتح حسابات HRB", nativeLimitAr:"القيد المالي يخضع لصلاحياته ومراجعته؛ حفظ طريقة التشغيل لا يستورد بيانات ولا يرحّل قيودًا.",
    module:"accounting", permission:"accounting", providerIds:["retail_erp_generic","retail_signed_export","retail_custom_readonly"],
    canonicalEntities:["customer","invoice","journal_entry","inventory_item"], canonicalEvent:"accounting.invoice.created" },
  { id:"commerce", titleAr:"المبيعات", descriptionAr:"اربط متجرك الحالي أو أدر المنتجات والطلبات والمبيعات من HRB.",
    nativePath:"/retail", nativeLabelAr:"فتح مبيعات HRB", nativeLimitAr:"إدارة المبيعات داخل HRB متاحة وفق الصلاحية؛ نشر المنتجات إلى متجر خارجي يحتاج تفويضًا ومزامنة متحققين.",
    module:"retail", permission:"retail", providerIds:["salla","zid","retail_pos_generic"],
    canonicalEntities:["customer","product","order","inventory_item"], canonicalEvent:"commerce.order.created" },
  { id:"communications", titleAr:"التواصل", descriptionAr:"أدر علاقة العملاء وأعمال التواصل في مكان واحد ثم اربط قنواتك.",
    nativePath:"/crm", nativeLabelAr:"فتح إدارة العملاء في HRB", nativeLimitAr:"إدارة العملاء والعروض متاحة؛ صندوق المحادثات الموحد والإرسال التلقائي يحتاجان استكمالًا واختبارًا فعليًا للقناة.",
    module:"crm", permission:"crm", providerIds:["whatsapp","telegram","email","stc","instagram","facebook","tiktok","snapchat","linkedin","youtube","x"],
    canonicalEntities:["customer","conversation","message","task"], canonicalEvent:"communications.message.received" },
  { id:"vision", titleAr:"الرؤية الذكية", descriptionAr:"اربط كاميراتك الموجودة أو ابدأ ربط مصدر تصوير مباشر من HRB.",
    nativePath:"/monitoring/connect", nativeLabelAr:"بدء ربط تصوير مباشر", nativeLimitAr:"يمكن بدء جلسة تصوير بموافقة صاحب الجهاز؛ ربط المسجل والحساسات وقياس الموقع واسترجاع الفيديو تحتاج قبولًا فعليًا مستقلًا.",
    module:"monitoring", permission:"monitoring", providerIds:["hik_connect","retail_nvr_onvif","retail_iot_sensor"],
    canonicalEntities:["site","device","observation","evidence"], canonicalEvent:"vision.observation.recorded" },
  { id:"fleet", titleAr:"الأسطول", descriptionAr:"اربط مزود تتبعك أو جهّز مركباتك داخل HRB ثم اربط أجهزة التتبع.",
    nativePath:"/logistics/fleet", nativeLabelAr:"فتح أسطول HRB", nativeLimitAr:"إدارة المركبات لا تثبت تتبعًا حيًا؛ استقبال الجهاز وموقعه والتنبيهات يحتاج مصدرًا مفوضًا ودليل تشغيل حديثًا.",
    module:"logistics", permission:"fleet", providerIds:["gps"],
    canonicalEntities:["vehicle","trip","position","evidence"], canonicalEvent:"vehicle.position.changed" },
];
export function getFabricService(id: string) { return FABRIC_SERVICES.find(service => service.id === id); }
export function serviceForProvider(id: string | null) { return FABRIC_SERVICES.find(service => id && service.providerIds.includes(id)); }

export const pathSelectionSchema = z.object({
  serviceId:z.enum(SERVICE_IDS), path:z.enum(["LINK_EXISTING","HRB_NATIVE"]),
  providerIntegrationId:connectionIdSchema.nullable().default(null),
  completeWithHrb:z.boolean().default(false), expectedRevision:z.number().int().min(0),
  idempotencyKey:z.string().uuid(),
}).strict().superRefine((value, ctx) => {
  const service = getFabricService(value.serviceId)!;
  if (value.path === "HRB_NATIVE" && (value.providerIntegrationId || value.completeWithHrb))
    ctx.addIssue({code:"custom",message:"المسار الداخلي لا يتطلب مزودًا"});
  if (value.path === "LINK_EXISTING" && (!value.providerIntegrationId || !service.providerIds.includes(value.providerIntegrationId)))
    ctx.addIssue({code:"custom",message:"اختر مصدرًا يدعم هذه الخدمة"});
});
export type PathSelectionInput = z.infer<typeof pathSelectionSchema>;
export const pathReceiptSchema = z.object({
  serviceId:z.enum(SERVICE_IDS), executionPath:z.enum(["LINK_EXISTING","HRB_NATIVE","HYBRID"]),
  providerIntegrationId:z.string().nullable(), revision:z.number().int().positive(), selectedAt:z.string(),
}).strict();
export type PathReceipt = z.infer<typeof pathReceiptSchema>;
export interface ConnectionEvidence { status:string; checkedAt:Date|string|null; checkResult:string|null; }
export function deriveFabricState(receipt:PathReceipt|null, evidence?:ConnectionEvidence, now = Date.now()):FabricState {
  if (!receipt) return "available";
  if (receipt.executionPath === "HRB_NATIVE") return "configured";
  if (!evidence) return "action_required";
  if (["DISABLED","SUSPENDED","REVOKED"].includes(evidence.status)) return "blocked";
  if (["DEGRADED","AUTH_FAILED","RATE_LIMITED","ERROR"].includes(evidence.status)) return "degraded";
  const checked = evidence.checkedAt ? new Date(evidence.checkedAt).getTime() : NaN;
  // Identity verification has a narrow scope. A legacy ACTIVE label is not runtime proof.
  if (evidence.status === "AUTH_VERIFIED" && evidence.checkResult === "AUTH_OK_NO_SYNC" &&
      Number.isFinite(checked) && checked <= now && now - checked <= 24*60*60*1000) return "connected";
  return "action_required";
}
export const FABRIC_STATE_LABELS: Record<FabricState,string> = {
  available:"اختر طريقة التشغيل",configured:"طريقة التشغيل محفوظة",connected:"هوية المصدر متحققة — التشغيل غير مختبر",
  syncing:"جارٍ تزامن متحقق",healthy:"تشغيل متحقق",degraded:"يحتاج مراجعة الاتصال",
  action_required:"تحتاج خطوة منك",blocked:"المصدر موقوف",
};
