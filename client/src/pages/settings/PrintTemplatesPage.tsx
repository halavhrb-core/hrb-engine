import { useState } from "react";
import { FileText, Truck, ShoppingCart, Package, DollarSign, Calendar, Users, BarChart3, Wrench, ChevronLeft } from "lucide-react";

interface Template {
  id: string;
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  bg: string;
  count?: number;
}

const templates: Template[] = [
  { id: "invoices", name: "تصاميم الفواتير/عروض الأسعار", icon: FileText, color: "text-blue-600", bg: "bg-blue-100", count: 3 },
  { id: "purchase", name: "تصاميم فواتير الشراء / مرتجعات المشتريات", icon: Truck, color: "text-orange-600", bg: "bg-orange-100", count: 2 },
  { id: "expenses", name: "المصروفات", icon: DollarSign, color: "text-red-600", bg: "bg-red-100", count: 1 },
  { id: "warehouse", name: "الأذون المخزنية", icon: Package, color: "text-teal-600", bg: "bg-teal-100", count: 2 },
  { id: "inventory", name: "ورق الجرد", icon: ShoppingCart, color: "text-indigo-600", bg: "bg-indigo-100", count: 1 },
  { id: "appointments", name: "المواعيد", icon: Calendar, color: "text-purple-600", bg: "bg-purple-100", count: 1 },
  { id: "products", name: "ملصقات المنتجات", icon: Package, color: "text-cyan-600", bg: "bg-cyan-100", count: 2 },
  { id: "customers", name: "العملاء", icon: Users, color: "text-green-600", bg: "bg-green-100", count: 1 },
  { id: "journal", name: "القيود اليومية", icon: BarChart3, color: "text-amber-600", bg: "bg-amber-100", count: 1 },
  { id: "maintenance", name: "أوامر الصيانة", icon: Wrench, color: "text-slate-600", bg: "bg-slate-100", count: 1 },
];

export default function PrintTemplatesPage() {
  const [selected, setSelected] = useState<string | null>(null);

  if (selected) {
    const tmpl = templates.find(t => t.id === selected)!;
    const Icon = tmpl.icon;
    return (
      <div className="p-4 max-w-2xl mx-auto" dir="rtl">
        <button onClick={() => setSelected(null)} className="flex items-center gap-2 text-sm text-blue-600 mb-4 hover:underline">
          <ChevronLeft size={16} />
          العودة للقوالب
        </button>
        <div className="flex items-center gap-3 mb-5">
          <div className={`w-12 h-12 rounded-xl ${tmpl.bg} flex items-center justify-center`}>
            <Icon size={24} className={tmpl.color} />
          </div>
          <div>
            <h1 className="font-bold text-gray-900">{tmpl.name}</h1>
            <p className="text-sm text-gray-500">{tmpl.count} قالب متاح</p>
          </div>
        </div>
        <div className="space-y-3">
          {Array.from({ length: tmpl.count || 1 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center justify-between hover:border-blue-300 hover:shadow-md transition-all cursor-pointer">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-lg ${tmpl.bg} flex items-center justify-center`}>
                  <Icon size={18} className={tmpl.color} />
                </div>
                <div>
                  <p className="font-medium text-gray-900 text-sm">القالب {i + 1} — {tmpl.name}</p>
                  <p className="text-xs text-gray-400">آخر تعديل: اليوم</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button className="text-xs bg-blue-50 text-blue-700 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors">معاينة</button>
                <button className="text-xs bg-gray-50 text-gray-700 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors">تعديل</button>
              </div>
            </div>
          ))}
          <button className="w-full border-2 border-dashed border-blue-200 rounded-2xl py-4 text-sm text-blue-600 hover:border-blue-400 hover:bg-blue-50 transition-all font-medium">
            + إضافة قالب جديد
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-900">قوالب الطباعة</h1>
        <p className="text-sm text-gray-500 mt-0.5">اختر نوع المستند لتخصيص قالب الطباعة</p>
      </div>
      {/* Grid of template categories — large icons like daftra */}
      <div className="grid grid-cols-1 gap-3">
        {templates.map((tmpl) => {
          const Icon = tmpl.icon;
          return (
            <button
              key={tmpl.id}
              onClick={() => setSelected(tmpl.id)}
              className="bg-white rounded-2xl border border-gray-200 p-5 flex items-center gap-4 hover:border-blue-300 hover:shadow-md transition-all text-right active:scale-[0.98]"
            >
              <div className={`w-16 h-16 rounded-2xl ${tmpl.bg} flex items-center justify-center shrink-0`}>
                <Icon size={32} className={tmpl.color} />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900 text-base">{tmpl.name}</p>
                <p className="text-sm text-gray-400 mt-0.5">{tmpl.count} قالب متاح</p>
              </div>
              <ChevronLeft size={18} className="text-gray-300 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
