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
        title: "إعداد الذكاء الاصطناعي",
        description: "إعداد خدمات الذكاء ومراجعة اتصالها.",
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
  // Tenant service operation belongs to the workspace, not to external connector setup.
  // Provider-specific destinations remain in the verified integration catalog.
  return [];}
