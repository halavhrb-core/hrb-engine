import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { BarChart3, BookOpen, FileText, DollarSign, TrendingUp, Calculator, Scale, Receipt, PieChart, Landmark } from "lucide-react";

const NAV_ITEMS = [
  { path: "/sectors/accounting", label: "نظرة عامة", icon: BarChart3 },
  { path: "/sectors/accounting/ledger", label: "دفتر الأستاذ", icon: BookOpen },
  { path: "/sectors/accounting/journal", label: "القيود اليومية", icon: FileText },
  { path: "/sectors/accounting/chart-of-accounts", label: "دليل الحسابات", icon: BookOpen },
  { path: "/sectors/accounting/receivables", label: "الذمم المدينة", icon: TrendingUp },
  { path: "/sectors/accounting/payables", label: "الذمم الدائنة", icon: DollarSign },
  { path: "/sectors/accounting/assets", label: "الأصول الثابتة", icon: Landmark },
  { path: "/sectors/accounting/tax", label: "محرك الضرائب / ZATCA", icon: Receipt },
  { path: "/sectors/accounting/budgeting", label: "الميزانية والتوقعات", icon: Calculator },
  { path: "/sectors/accounting/reports", label: "القوائم المالية", icon: PieChart },
  { path: "/sectors/accounting/cost-centers", label: "مراكز التكلفة", icon: Scale },
];

function AccountingOverview() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">المحاسبة والمالية</h1>
        <p className="text-muted-foreground text-sm mt-1">محرك مالي كامل — General Ledger، ZATCA، القوائم المالية</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { label: "دفتر الأستاذ", path: "/sectors/accounting/ledger", icon: BookOpen, color: "from-amber-500 to-amber-700", desc: "سجل كامل لجميع المعاملات المالية" },
          { label: "القيود اليومية", path: "/sectors/accounting/journal", icon: FileText, color: "from-blue-500 to-blue-700", desc: "إنشاء ومراجعة القيود المحاسبية" },
          { label: "دليل الحسابات", path: "/sectors/accounting/chart-of-accounts", icon: BookOpen, color: "from-green-500 to-green-700", desc: "هيكل الحسابات حسب المعايير السعودية" },
          { label: "ZATCA / الضرائب", path: "/sectors/accounting/tax", icon: Receipt, color: "from-red-500 to-red-700", desc: "تكامل كامل مع هيئة الزكاة والضريبة" },
          { label: "القوائم المالية", path: "/sectors/accounting/reports", icon: PieChart, color: "from-purple-500 to-purple-700", desc: "الميزانية، الأرباح والخسائر، التدفق النقدي" },
          { label: "مراكز التكلفة", path: "/sectors/accounting/cost-centers", icon: Scale, color: "from-teal-500 to-teal-700", desc: "توزيع التكاليف على المشاريع والأقسام" },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <a key={card.path} href={card.path} className="group block p-5 rounded-2xl border border-border bg-card hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer">
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${card.color} flex items-center justify-center mb-3`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <h3 className="font-bold text-foreground text-sm mb-1">{card.label}</h3>
              <p className="text-xs text-muted-foreground">{card.desc}</p>
            </a>
          );
        })}
      </div>
      {/* Compliance Banner */}
      <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-3">
          <Receipt className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-foreground">متوافق مع ZATCA الفاتورة الإلكترونية</p>
            <p className="text-xs text-muted-foreground mt-1">النظام مُعدّ للتكامل مع بوابة ZATCA لإصدار الفواتير الإلكترونية وتقديم الإقرارات الضريبية وفق المرحلة الثانية من التحول الرقمي.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function GeneralLedger() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">دفتر الأستاذ العام</h1>
          <p className="text-muted-foreground text-sm mt-1">سجل كامل لجميع المعاملات المالية</p>
        </div>
        <div className="flex gap-2">
          <button className="px-4 py-2 rounded-lg bg-secondary text-sm font-medium hover:bg-secondary/80 transition-colors">تصدير Excel</button>
          <button className="px-4 py-2 rounded-lg bg-secondary text-sm font-medium hover:bg-secondary/80 transition-colors">طباعة</button>
          <button className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors">+ قيد جديد</button>
        </div>
      </div>
      <div className="rounded-xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50">
            <tr>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">التاريخ</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">رقم القيد</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">الوصف</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">مدين</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">دائن</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">الرصيد</th>
              <th className="text-right px-4 py-3 font-semibold text-muted-foreground">الحالة</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-border">
              <td className="px-4 py-3 text-muted-foreground" colSpan={7}>
                <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                  <BookOpen size={20} />
                  <span>لا توجد قيود محاسبية — أضف قيداً جديداً للبدء</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ZATCAPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">تكامل ZATCA — الفاتورة الإلكترونية</h1>
        <p className="text-muted-foreground text-sm mt-1">إدارة الفواتير الإلكترونية وفق متطلبات هيئة الزكاة والضريبة والجمارك</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          { label: "الفواتير المُصدَرة", value: "0", color: "text-green-500", desc: "فاتورة إلكترونية" },
          { label: "في الانتظار", value: "0", color: "text-amber-500", desc: "تحتاج إرسال" },
          { label: "مرفوضة", value: "0", color: "text-red-500", desc: "تحتاج مراجعة" },
        ].map((stat) => (
          <div key={stat.label} className="p-5 rounded-xl border border-border bg-card">
            <p className={`text-3xl font-bold ${stat.color} mb-1`}>{stat.value}</p>
            <p className="text-sm font-medium text-foreground">{stat.label}</p>
            <p className="text-xs text-muted-foreground">{stat.desc}</p>
          </div>
        ))}
      </div>
      <div className="p-5 rounded-xl border border-border bg-card">
        <h3 className="font-semibold text-foreground mb-3">إعدادات ZATCA</h3>
        <div className="space-y-3">
          {[
            { label: "رقم السجل التجاري", placeholder: "1234567890" },
            { label: "الرقم الضريبي", placeholder: "300000000000003" },
            { label: "رمز الشهادة (CSID)", placeholder: "أدخل رمز الشهادة..." },
          ].map((field) => (
            <div key={field.label}>
              <label className="block text-xs font-medium text-muted-foreground mb-1">{field.label}</label>
              <input
                type="text"
                placeholder={field.placeholder}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          ))}
          <button className="w-full mt-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors">
            حفظ إعدادات ZATCA
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AccountingSector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/accounting/ledger") return <GeneralLedger />;
    if (location === "/sectors/accounting/tax") return <ZATCAPage />;
    return <AccountingOverview />;
  };
  return (
    <SectorLayout
      sectorName="المحاسبة والمالية"
      sectorColor="from-amber-600 to-amber-800"
      navItems={NAV_ITEMS}
      sectorIcon={BarChart3}
    >
      {renderContent()}
    </SectorLayout>
  );
}
