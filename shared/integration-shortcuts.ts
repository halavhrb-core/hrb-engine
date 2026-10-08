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
  return [
    {
      path: "/accounting",
      title: "الطبقة المحاسبية الذكية",
      description: "فتح الحسابات والفواتير والتقارير.",
    },
    {
      path: "/sectors/ai",
      title: "خدمات الذكاء الاصطناعي",
      description: "فتح خدمات المحتوى والنمو للمؤسسة.",
    },
    {
      path: "/hr/employees",
      title: "ربط الموظفين",
      description: "فتح الموظفين والورديات والمواقع.",
    },
    {
      path: "/templates",
      title: "القوالب وإنشاء قالب",
      description: "إنشاء قوالب خطوات العمل وحفظها.",
    },
    {
      path: "/advisor",
      title: "مستشار المؤسسة",
      description: "فتح مستشار المؤسسة وخدماته المتاحة.",
    },
  ];
}
