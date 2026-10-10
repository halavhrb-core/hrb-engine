import { Link } from "react-router-dom";
import { HRBSectorShell } from "@/components/HRBSectorShell";

// Custom business step templates are saved by the tenant integration center.
// Adding a new software sector requires an implemented and reviewed release.
export default function ServiceTemplateWizard() {
  return <HRBSectorShell title="قوالب الخدمات" subtitle="اختيار قوالب النشاط وإنشاء قوالب خطوات المؤسسة" backHref="/admin/platform" backLabel="إدارة المنصة">
    <div className="mx-auto max-w-2xl space-y-4 p-6" dir="rtl">
      <p>ينشئ مدير المؤسسة قالب خطوات محفوظًا من مركز الربط داخل مؤسسته. كل خطوة تفتح الخدمة المصرح بها؛ لا يؤدي حفظ القالب إلى إنشاء قطاع برمجي أو تشغيل خدمة خارجية.</p>
      <Link to="/admin/integrations" className="block rounded-xl bg-blue-700 p-4 font-bold text-white">عرض خدمات الربط والقوالب</Link>
    </div>
  </HRBSectorShell>;
}
