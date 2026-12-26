export interface IntegrationShortcut {
  path: string;
  title: string;
  description: string;
}

/** Scope is supplied by the guarded page, never inferred from browser storage. */
export function integrationShortcuts(
  catalogOnly: boolean,
): readonly IntegrationShortcut[] {
  if (catalogOnly)
    return [
      {
        path: "/admin/platform/content",
        title: "تجهيز المحتوى",
        description: "تدقيق النصوص وتجهيز الصور والفيديوهات للمنصة.",
      },
      {
        path: "/settings/ai-providers",
        title: "إعداد Google Gemini والذكاء الاصطناعي",
        description: "اختبار Gemini وبقية مزودي الذكاء وإدارة إعداداتهم.",
      },
      {
        path: "/admin/tenants",
        title: "إعداد المؤسسات",
        description: "إدارة حسابات المؤسسات وخدماتها.",
      },
      {
        path: "/templates",
        title: "القوالب وإنشاء قالب",
        description: "إنشاء قوالب خطوات العمل وحفظها.",
      },
      {
        path: "/admin/agent-console",
        title: "الوكلاء",
        description: "مراجعة مهام الوكلاء وحالة تنفيذها.",
      },
    ];
  // Internal HRB services belong to the workspace navigation, not external setup.
  // Provider-specific follow-up destinations are revealed only after verification.
  return [];
}
