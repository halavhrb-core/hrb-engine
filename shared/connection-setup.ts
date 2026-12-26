import { z } from "zod";

export const CONNECTION_METADATA_PATHS = [
  "integrations.serviceCenter",
  "integrations.selectServicePath",
  "integrations.connectionCenter",
  "integrations.beginConnection",
  "integrations.saveSetup",
  "integrations.getSetup",
  "integrations.saveCredential",
  "integrations.verifyConnection",
  "integrations.listTemplates",
  "integrations.saveTemplate",
] as const;

// X's provider ID is the only single-character ID in the catalog.
export const connectionIdSchema = z.union([z.literal("x"), z.string().min(2).max(64)]);
export const beginConnectionSchema = z.object({
  integrationId: z.string().trim().pipe(connectionIdSchema),
});
export const getSetupSchema = z.object({ integrationId: connectionIdSchema }).strict();

export const setupSchema = z
  .object({
    integrationId: connectionIdSchema,
    sourceAlias: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(
        /^[\p{L}\p{N} ._-]+$/u,
        "استخدم اسمًا تعريفيًا فقط دون روابط أو أسرار"
      ),
    productVersion: z
      .string()
      .trim()
      .max(60)
      .regex(/^[\p{L}\p{N} ._-]*$/u)
      .default(""),
    purpose: z
      .enum(["READ_ONLY", "NOTIFICATIONS", "CONTENT_REVIEW"])
      .default("READ_ONLY"),
  })
  .strict();

export const SOCIAL_CREDENTIAL_IDS = ["facebook", "instagram", "tiktok", "snapchat", "linkedin", "youtube", "x"] as const;
export const CREDENTIAL_IDS = ["telegram", "salla", "zid", "whatsapp", ...SOCIAL_CREDENTIAL_IDS] as const;

export const credentialSchema = z
  .object({
    integrationId: z.enum(CREDENTIAL_IDS),
    accessToken: z
      .string()
      .trim()
      .min(16)
      .max(2048)
      .regex(/^[A-Za-z0-9_.:~+\/=-]+$/),
    authorizationToken: z
      .string()
      .trim()
      .min(16)
      .max(2048)
      .regex(/^[A-Za-z0-9_.:-]+$/)
      .optional(),
    providerAccountId: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
    phoneNumberId: z
      .string()
      .regex(/^\d{5,30}$/)
      .optional(),
    graphVersion: z
      .string()
      .regex(/^v\d{1,3}\.\d{1,2}$/)
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (SOCIAL_CREDENTIAL_IDS.some(id => id === v.integrationId) && !v.providerAccountId)
      ctx.addIssue({code: "custom", path: ["providerAccountId"], message: "أدخل معرف الحساب أو القناة المطلوب التحقق منه"});
    if (["facebook", "instagram"].includes(v.integrationId) && !v.graphVersion)
      ctx.addIssue({code: "custom", path: ["graphVersion"], message: "أدخل إصدار Meta المعتمد في حسابك"});
    if (v.integrationId === "whatsapp" && (!v.phoneNumberId || !v.graphVersion))
      ctx.addIssue({
        code: "custom",
        message: "أدخل معرف رقم واتساب وإصدار واجهة Meta المعتمد في حسابك",
      });
    if (v.integrationId === "zid" && !v.authorizationToken)
      ctx.addIssue({
        code: "custom",
        path: ["authorizationToken"],
        message: "يتطلب زد رمز التطبيق ورمز المتجر",
      });
    if (
      v.integrationId === "telegram" &&
      !/^\d+:[A-Za-z0-9_-]+$/.test(v.accessToken)
    )
      ctx.addIssue({
        code: "custom",
        path: ["accessToken"],
        message: "صيغة رمز البوت غير صالحة",
      });
  });

export const TEMPLATE_STEPS = [
  {
    id: "sites",
    label: "مواقع المؤسسة",
    path: "/locations/branches",
    module: "locations",
  },
  {
    id: "employees",
    label: "الموظفون والورديات",
    path: "/hr/employees",
    module: "hr",
  },
  {
    id: "cameras",
    label: "الأجهزة والكاميرات",
    path: "/monitoring/cameras",
    module: "monitoring",
  },
  {
    id: "accounting",
    label: "المراجعة المحاسبية",
    path: "/accounting",
    module: "accounting",
  },
  {
    id: "source",
    label: "ربط مصدر القراءة الذكية",
    path: "/owner/connect-source",
    module: "settings",
  },
  {
    id: "ai",
    label: "خدمات الذكاء",
    path: "/sectors/ai",
    module: "ai_services",
  },
  {
    id: "integrations",
    label: "ربط خدمات المؤسسة",
    path: "/integrations",
    module: "integrations",
  },
  {
    id: "reports",
    label: "مراجعة التقارير",
    path: "/reports",
    module: "reports",
  },
] as const;

export const templateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[\p{L}\p{N} ._-]+$/u),
    steps: z
      .array(
        z.enum([
          "sites",
          "employees",
          "cameras",
          "accounting",
          "source",
          "ai",
          "integrations",
          "reports",
        ])
      )
      .min(1)
      .max(8)
      .refine(v => new Set(v).size === v.length, "لا تكرر الخطوة في القالب"),
  })
  .strict();
export type ConnectionSetup = z.infer<typeof setupSchema>;
export type ConnectionCredentials = z.infer<typeof credentialSchema>;
export type CustomerTemplate = z.infer<typeof templateSchema> & {
  id: string;
  state: "DRAFT";
  createdAt: string;
};
