import {
  Activity,
  Boxes,
  Gauge,
  LayoutDashboard,
  Radar,
  ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

const ADMIN_AREAS = [
  {
    path: "/admin/platform",
    title: "إدارة المنصة",
    description: "حالة المؤسسة والاشتراك ونطاقات التحكم الأساسية.",
    icon: ShieldCheck,
  },
  {
    path: "/admin/modules",
    title: "القطاعات والحزم",
    description: "إدارة الوحدات المفعلة من مصدر الصلاحيات المركزي.",
    icon: Boxes,
  },
  {
    path: "/admin/platform-monitor",
    title: "مراقب المنصة",
    description: "متابعة الحالة التشغيلية والعوائق والأدلة الموثقة.",
    icon: Radar,
  },
  {
    path: "/admin/readiness-overview",
    title: "نظرة الجاهزية",
    description: "عرض بوابات الجاهزية قبل الاعتماد أو التوسع التشغيلي.",
    icon: Gauge,
  },
  {
    path: "/command",
    title: "مركز القيادة السيادي",
    description: "الوصول إلى مؤشرات ومهام التشغيل من نقطة مركزية.",
    icon: LayoutDashboard,
  },
  {
    path: "/settings/activity-log",
    title: "سجل النشاط",
    description: "مراجعة الأحداث التشغيلية المسجلة بدل الاعتماد على حالة واجهة ثابتة.",
    icon: Activity,
  },
] as const;

export default function AdminDashboard() {
  const navigate = useNavigate();

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">لوحة الإدارة</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
          وصول سريع إلى أسطح الإدارة الموصولة فعليًا. الأدوات غير المكتملة لا تُعرض هنا كأنها جاهزة.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ADMIN_AREAS.map(area => {
          const Icon = area.icon;
          return (
            <button
              key={area.path}
              type="button"
              onClick={() => navigate(area.path)}
              className="min-h-36 rounded-2xl border border-border bg-card p-5 text-right shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="font-bold text-foreground">{area.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{area.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
