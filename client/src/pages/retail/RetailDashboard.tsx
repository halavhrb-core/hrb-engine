import { ArrowLeft, Boxes, ClipboardCheck, ScanLine, ShoppingCart, Smartphone } from "lucide-react";
import { Link } from "react-router-dom";

const capabilities = [
  {
    icon: Smartphone,
    title: "نقطة بيع متنقلة",
    description: "شغّل البيع من الجوال أو الكمبيوتر عند تعطل جهاز الكاشير، مع نفس نطاق الفرع والصندوق.",
    href: "/retail/pos",
    action: "فتح نقطة البيع",
  },
  {
    icon: ScanLine,
    title: "تعرف على الصنف بالباركود",
    description: "كاميرا الجوال أو قارئ USB / Bluetooth أو الإدخال اليدوي، ثم مطابقة الصنف قبل إضافته للسلة.",
    href: "/retail/pos",
    action: "بدء المسح",
  },
  {
    icon: Boxes,
    title: "الأصناف والمخزون",
    description: "إدارة الأصناف ومراجعة الرصيد الذي تعتمد عليه نقطة البيع عند تثبيت العملية.",
    href: "/retail/products",
    action: "عرض الأصناف",
  },
  {
    icon: ClipboardCheck,
    title: "العمليات والرقابة",
    description: "مراجعة نطاقات التشغيل والإغلاقات والحركات دون خلط صلاحيات المالك بصلاحيات الكاشير.",
    href: "/retail/operations",
    action: "فتح العمليات",
  },
];

export default function RetailDashboard() {
  return (
    <main className="p-4 md:p-6" dir="rtl">
      <section className="mx-auto max-w-6xl">
        <header className="overflow-hidden rounded-3xl bg-emerald-950 p-6 text-white md:flex md:items-center md:justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-200">HRB للمبيعات</p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-black md:text-3xl">
              <ShoppingCart className="h-7 w-7" />
              المبيعات ونقطة البيع من أي جهاز
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-emerald-100">
              البيع، الباركود، السلة، شاشة العميل وحركة المخزون تعمل ضمن نفس مسار HRB الموثق. لا يحتاج تعطل جهاز نقطة البيع إلى إيقاف تسجيل المبيعات.
            </p>
          </div>
          <Link
            to="/retail/pos"
            className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 text-sm font-black text-emerald-950 md:mt-0"
          >
            فتح Pocket POS
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </header>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {capabilities.map(item => {
            const Icon = item.icon;
            return (
              <Link
                key={item.title}
                to={item.href}
                className="group rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-800">
                    <Icon className="h-6 w-6" />
                  </div>
                  <ArrowLeft className="mt-2 h-5 w-5 text-slate-400 transition group-hover:-translate-x-1 group-hover:text-emerald-700" />
                </div>
                <h2 className="mt-4 text-lg font-black text-slate-950">{item.title}</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">{item.description}</p>
                <p className="mt-4 text-xs font-black text-emerald-800">{item.action}</p>
              </Link>
            );
          })}
        </div>

        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-600">
          تحفظ السلة محليًا كاستمرارية تشغيلية فقط؛ السعر والمخزون والصلاحيات يعاد التحقق منها في الخادم عند تثبيت البيع، ويمنع مرجع العملية تكرار الخصم عند إعادة المحاولة.
        </div>
      </section>
    </main>
  );
}
