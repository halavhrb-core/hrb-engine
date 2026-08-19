import { useNavigate } from "react-router-dom";
import SectorLayout from "@/components/SectorLayout";
import { Wrench, Package, BarChart3, Settings } from "lucide-react";

const NAV_ITEMS = [
  { path: "/sectors/maintenance", label: "لوحة الصيانة", icon: Wrench },
  { path: "/inventory/spare-parts", label: "قطع الغيار", icon: Package },
  { path: "/accounting/fixed-assets", label: "الأصول الثابتة", icon: Settings },
  { path: "/reports", label: "التقارير", icon: BarChart3 },
] as const;

export default function MaintenanceSector() {
  const navigate = useNavigate();

  return (
    <SectorLayout sectorName="الصيانة والأصول" sectorColor="from-orange-600 to-orange-800" navItems={NAV_ITEMS} sectorIcon={Wrench}>
      <div className="p-4 sm:p-6" dir="rtl">
        <div className="mx-auto max-w-5xl">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-600 text-white">
              <Wrench size={21} />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">الصيانة والأصول</h2>
              <p className="text-sm text-gray-500">وصول مباشر إلى الوظائف التشغيلية المتاحة فعليًا دون مسارات وهمية.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {NAV_ITEMS.slice(1).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  type="button"
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm transition hover:border-orange-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                >
                  <span className="grid size-11 place-items-center rounded-xl bg-orange-600 text-white"><Icon size={20} /></span>
                  <span className="text-sm font-bold text-gray-900">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </SectorLayout>
  );
}
