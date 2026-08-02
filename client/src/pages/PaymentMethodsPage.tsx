import { useState } from "react";
import { CreditCard, Building2, Banknote, CheckSquare, Smartphone, Globe, Star, Settings2, Plus, ExternalLink } from "lucide-react";

interface PaymentMethod {
  id: string;
  name: string;
  nameAr: string;
  logo?: string;
  logoIcon?: React.ComponentType<{ size?: number; className?: string }>;
  logoColor: string;
  logoBg: string;
  category: "manual" | "online";
  categoryLabel: string;
  docsUrl?: string;
  enabled: boolean;
  isDefault?: boolean;
  description?: string;
}

const initialMethods: PaymentMethod[] = [
  // Manual
  { id: "bank_transfer", name: "Bank Transfer", nameAr: "تحويل بنكي", logoIcon: Building2, logoColor: "text-blue-700", logoBg: "bg-blue-100", category: "manual", categoryLabel: "وسائل الدفع اليدوية", enabled: true, isDefault: true, description: "تحويل مباشر للحساب البنكي" },
  { id: "cash", name: "Cash", nameAr: "نقدي", logoIcon: Banknote, logoColor: "text-green-700", logoBg: "bg-green-100", category: "manual", categoryLabel: "وسائل الدفع اليدوية", enabled: true, isDefault: true, description: "دفع نقدي مباشر" },
  { id: "check", name: "Check", nameAr: "شيك", logoIcon: CheckSquare, logoColor: "text-purple-700", logoBg: "bg-purple-100", category: "manual", categoryLabel: "وسائل الدفع اليدوية", enabled: true, description: "دفع بالشيك البنكي" },
  { id: "credit_card", name: "Credit Card", nameAr: "بطاقة ائتمان", logoIcon: CreditCard, logoColor: "text-cyan-700", logoBg: "bg-cyan-100", category: "manual", categoryLabel: "وسائل الدفع اليدوية", enabled: false, description: "بطاقة ائتمان أو خصم" },
  // Online
  { id: "payfort", name: "PayFort", nameAr: "PayFort", logoIcon: Globe, logoColor: "text-amber-700", logoBg: "bg-amber-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://payfort.com", description: "بوابة دفع أمازون" },
  { id: "paymob", name: "Paymob", nameAr: "Paymob", logoIcon: Smartphone, logoColor: "text-emerald-700", logoBg: "bg-emerald-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://paymob.com", description: "بوابة دفع إلكتروني" },
  { id: "paypal", name: "PayPal", nameAr: "PayPal Version 2", logoIcon: Globe, logoColor: "text-blue-900", logoBg: "bg-blue-50", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://paypal.com", description: "الدفع عبر PayPal" },
  { id: "stripe", name: "Stripe", nameAr: "Stripe", logoIcon: CreditCard, logoColor: "text-indigo-700", logoBg: "bg-indigo-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://stripe.com", description: "بوابة دفع عالمية" },
  { id: "neoleap", name: "NeoLeap POS", nameAr: "NeoLeap POS", logoIcon: Smartphone, logoColor: "text-teal-700", logoBg: "bg-teal-100", category: "online", categoryLabel: "وسائل الدفع اليدوية", enabled: false, docsUrl: "https://neoleap.com.sa", description: "نقاط بيع NeoLeap" },
  { id: "authorize", name: "Authorize.Net", nameAr: "Authorize.Net", logoIcon: Globe, logoColor: "text-slate-700", logoBg: "bg-slate-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://authorize.net", description: "بوابة Visa" },
  { id: "2checkout", name: "2Checkout", nameAr: "2Checkout (Verifone)", logoIcon: Globe, logoColor: "text-rose-700", logoBg: "bg-rose-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://verifone.com", description: "Verifone / 2Checkout" },
  { id: "tabby", name: "Tabby", nameAr: "Tabby", logoIcon: Smartphone, logoColor: "text-green-700", logoBg: "bg-green-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://docs.tabby.ai", description: "الدفع بالتقسيط" },
  { id: "tamara", name: "Tamara Pay", nameAr: "Tamara Pay", logoIcon: Smartphone, logoColor: "text-gray-900", logoBg: "bg-gray-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://api-reference.tamara.co", description: "الدفع بالتقسيط" },
  { id: "tap", name: "Tap", nameAr: "Tap", logoIcon: Globe, logoColor: "text-gray-900", logoBg: "bg-gray-100", category: "online", categoryLabel: "وسائل الدفع الاونلاين", enabled: false, docsUrl: "https://tap.company", description: "بوابة دفع Tap" },
];

export default function PaymentMethodsPage() {
  const [methods, setMethods] = useState(initialMethods);
  const [configuring, setConfiguring] = useState<string | null>(null);

  const toggle = (id: string) => {
    setMethods(prev => prev.map(m => m.id === id ? { ...m, enabled: !m.enabled } : m));
  };

  const setDefault = (id: string) => {
    setMethods(prev => prev.map(m => ({ ...m, isDefault: m.id === id })));
  };

  const manualMethods = methods.filter(m => m.category === "manual");
  const onlineMethods = methods.filter(m => m.category === "online");

  const MethodCard = ({ method }: { method: PaymentMethod }) => {
    const Icon = method.logoIcon!;
    return (
      <div className={`bg-white rounded-2xl border-2 transition-all duration-200 overflow-hidden ${
        method.enabled ? "border-blue-200 shadow-md" : "border-gray-100 shadow-sm"
      }`}>
        {/* Logo row */}
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${method.logoBg}`}>
              <Icon size={24} className={method.logoColor} />
            </div>
            <div>
              <p className="font-bold text-gray-900 text-sm">{method.nameAr}</p>
              {method.docsUrl && (
                <a href={method.docsUrl} target="_blank" rel="noopener noreferrer"
                   className="flex items-center gap-1 text-xs text-blue-500 hover:underline">
                  <ExternalLink size={10} />
                  {method.docsUrl.replace("https://", "")}
                </a>
              )}
              {method.description && !method.docsUrl && (
                <p className="text-xs text-gray-400">{method.description}</p>
              )}
            </div>
          </div>
          {method.isDefault && (
            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">افتراضي</span>
          )}
        </div>
        {/* Actions row */}
        <div className="flex items-center justify-between px-4 pb-3 pt-1 border-t border-gray-50">
          <div className="flex items-center gap-3">
            {/* Toggle */}
            <button
              onClick={() => toggle(method.id)}
              className={`relative w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none ${
                method.enabled ? "bg-green-500" : "bg-gray-200"
              }`}
            >
              <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all duration-200 ${
                method.enabled ? "right-0.5" : "left-0.5"
              }`} />
            </button>
            {/* Star */}
            <button
              onClick={() => setDefault(method.id)}
              className={`p-1.5 rounded-lg transition-colors ${
                method.isDefault ? "text-amber-500 bg-amber-50" : "text-gray-300 hover:text-amber-400 hover:bg-amber-50"
              }`}
              title="تعيين كافتراضي"
            >
              <Star size={15} fill={method.isDefault ? "currentColor" : "none"} />
            </button>
          </div>
          <button
            onClick={() => setConfiguring(configuring === method.id ? null : method.id)}
            className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors"
          >
            <Settings2 size={13} />
            إدارة
          </button>
        </div>
        {/* Config panel */}
        {configuring === method.id && (
          <div className="mx-4 mb-3 p-3 bg-blue-50 rounded-xl border border-blue-100 text-sm">
            <p className="font-medium text-blue-800 mb-2">إعدادات {method.nameAr}</p>
            {method.category === "online" ? (
              <div className="space-y-2">
                <input className="w-full px-3 py-2 rounded-lg border border-blue-200 text-xs bg-white" placeholder="API Key" />
                <input className="w-full px-3 py-2 rounded-lg border border-blue-200 text-xs bg-white" placeholder="Secret Key" />
                <button className="w-full bg-blue-600 text-white text-xs py-2 rounded-lg font-medium">حفظ الإعدادات</button>
              </div>
            ) : (
              <div className="space-y-2">
                <input className="w-full px-3 py-2 rounded-lg border border-blue-200 text-xs bg-white" placeholder="اسم طريقة الدفع" defaultValue={method.nameAr} />
                <textarea className="w-full px-3 py-2 rounded-lg border border-blue-200 text-xs bg-white resize-none" rows={2} placeholder="تعليمات الدفع للعميل" />
                <button className="w-full bg-blue-600 text-white text-xs py-2 rounded-lg font-medium">حفظ</button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-bold text-gray-900">طرق الدفع</h1>
          <p className="text-sm text-gray-500 mt-0.5">{methods.filter(m => m.enabled).length} طريقة مفعّلة</p>
        </div>
        <button className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium shadow-sm hover:bg-blue-700 transition-colors">
          <Plus size={16} />
          إضافة
        </button>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-green-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-green-700">{methods.filter(m => m.enabled).length}</p>
          <p className="text-xs text-green-600">مفعّلة</p>
        </div>
        <div className="bg-gray-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-gray-700">{methods.filter(m => !m.enabled).length}</p>
          <p className="text-xs text-gray-500">معطّلة</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-amber-700">{methods.filter(m => m.isDefault).length}</p>
          <p className="text-xs text-amber-600">افتراضية</p>
        </div>
      </div>

      {/* Manual Methods */}
      <div className="mb-5">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-1 h-5 bg-blue-600 rounded-full" />
          <h2 className="font-bold text-gray-800 text-sm">وسائل الدفع اليدوية</h2>
        </div>
        <div className="space-y-3">
          {manualMethods.map(m => <MethodCard key={m.id} method={m} />)}
        </div>
      </div>

      {/* Online Methods */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-1 h-5 bg-purple-600 rounded-full" />
          <h2 className="font-bold text-gray-800 text-sm">وسائل الدفع الاونلاين</h2>
        </div>
        <div className="space-y-3">
          {onlineMethods.map(m => <MethodCard key={m.id} method={m} />)}
        </div>
      </div>
    </div>
  );
}
