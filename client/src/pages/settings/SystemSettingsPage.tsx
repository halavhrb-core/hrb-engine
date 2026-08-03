import { useState } from "react";
import { Mail, MessageSquare, Hash, Percent, Puzzle, Palette, Key, ChevronLeft, CheckCircle, AlertCircle, Brain, Shield } from "lucide-react";
import { Link } from "wouter";

interface SettingSection {
  id: string;
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  bg: string;
  description: string;
  status: "configured" | "not_configured" | "partial";
}

const sections: SettingSection[] = [
  { id: "account", name: "معلومات الحساب", icon: Palette, color: "text-blue-600", bg: "bg-blue-100", description: "اسم المؤسسة، الشعار، العنوان، الرقم الضريبي", status: "configured" },
  { id: "smtp", name: "إعدادات البريد SMTP", icon: Mail, color: "text-indigo-600", bg: "bg-indigo-100", description: "خادم البريد لإرسال الفواتير والإشعارات", status: "not_configured" },
  { id: "sms", name: "إعدادات الـ SMS", icon: MessageSquare, color: "text-green-600", bg: "bg-green-100", description: "إرسال رسائل OTP وإشعارات العملاء", status: "not_configured" },
  { id: "numbering", name: "إعدادات الترقيم التسلسلي", icon: Hash, color: "text-amber-600", bg: "bg-amber-100", description: "بادئة الفواتير، الأوامر، الشحنات", status: "configured" },
  { id: "tax", name: "إعدادات الضرائب", icon: Percent, color: "text-red-600", bg: "bg-red-100", description: "ضريبة القيمة المضافة 15%، الاستثناءات", status: "configured" },
  { id: "zatca", name: "الفاتورة الإلكترونية ZATCA", icon: CheckCircle, color: "text-teal-600", bg: "bg-teal-100", description: "الربط المباشر مع هيئة الزكاة والدخل — المرحلة الثانية", status: "not_configured" },
  { id: "apps", name: "إدارة التطبيقات", icon: Puzzle, color: "text-purple-600", bg: "bg-purple-100", description: "تفعيل وتعطيل وحدات المنصة", status: "configured" },
  { id: "api", name: "مفاتيح API", icon: Key, color: "text-slate-600", bg: "bg-slate-100", description: "مفاتيح الوصول للتكاملات الخارجية", status: "partial" },
  { id: "ai-providers", name: "مزودو الذكاء الاصطناعي", icon: Brain, color: "text-cyan-600", bg: "bg-cyan-100", description: "سجل مزودي AI: OpenAI، Gemini، Claude، DeepSeek، Manus", status: "not_configured" },
  { id: "microsoft-oauth", name: "تسجيل الدخول Microsoft", icon: Shield, color: "text-blue-600", bg: "bg-blue-100", description: "Microsoft OAuth 2.0 / OIDC — PKCE Flow للأفراد والمؤسسات", status: "not_configured" },
];

const statusConfig = {
  configured: { label: "مُهيَّأ", color: "text-green-700", bg: "bg-green-100" },
  not_configured: { label: "غير مُهيَّأ", color: "text-red-600", bg: "bg-red-50" },
  partial: { label: "جزئي", color: "text-amber-600", bg: "bg-amber-50" },
};

const sectionForms: Record<string, React.FC<{ onBack: () => void }>> = {
  smtp: ({ onBack }) => (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-blue-600 mb-4 hover:underline"><ChevronLeft size={16} />العودة</button>
      <h2 className="text-lg font-bold text-gray-900 mb-4">إعدادات البريد SMTP</h2>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 flex items-start gap-2">
        <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
        <p className="text-xs text-amber-700">لم يتم تهيئة البريد بعد. أضف بيانات خادم SMTP لإرسال الفواتير والإشعارات.</p>
      </div>
      <div className="space-y-3">
        {[["خادم SMTP", "smtp.gmail.com"], ["المنفذ", "587"], ["البريد المرسل", "info@company.com"], ["كلمة المرور", ""]].map(([label, placeholder]) => (
          <div key={label}>
            <label className="text-xs font-medium text-gray-700 mb-1 block">{label}</label>
            <input type={label === "كلمة المرور" ? "password" : "text"} placeholder={placeholder}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:outline-none" />
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <button className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl text-sm font-medium">حفظ الإعدادات</button>
          <button className="flex-1 bg-gray-100 text-gray-700 py-2.5 rounded-xl text-sm font-medium">اختبار الاتصال</button>
        </div>
      </div>
    </div>
  ),
  zatca: ({ onBack }) => (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-blue-600 mb-4 hover:underline"><ChevronLeft size={16} />العودة</button>
      <h2 className="text-lg font-bold text-gray-900 mb-1">الفاتورة الإلكترونية ZATCA</h2>
      <p className="text-sm text-gray-500 mb-4">الربط المباشر مع هيئة الزكاة والدخل — المرحلة الثانية</p>
      <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4 flex items-start gap-2">
        <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold text-red-700">NOT_CONFIGURED</p>
          <p className="text-xs text-red-600 mt-0.5">يحتاج شهادة ZATCA وبيانات اعتماد من هيئة الزكاة والدخل</p>
        </div>
      </div>
      <div className="space-y-3">
        {["رقم التسجيل الضريبي (VAT)", "رقم الشهادة", "مفتاح الشهادة الخاص"].map(label => (
          <div key={label}>
            <label className="text-xs font-medium text-gray-700 mb-1 block">{label}</label>
            <input className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-teal-400 focus:outline-none" placeholder={`أدخل ${label}`} />
          </div>
        ))}
        <div className="bg-blue-50 rounded-xl p-3 text-xs text-blue-700">
          <p className="font-bold mb-1">خطوات التفعيل:</p>
          <ol className="space-y-1 list-decimal list-inside">
            <li>سجّل في بوابة هيئة الزكاة والدخل</li>
            <li>فعّل تطبيق "الفاتورة الإلكترونية السعودية"</li>
            <li>احصل على شهادة CSID</li>
            <li>أدخل البيانات أعلاه واضغط تفعيل</li>
          </ol>
        </div>
        <button className="w-full bg-teal-600 text-white py-2.5 rounded-xl text-sm font-medium">تفعيل الربط</button>
      </div>
    </div>
  ),
  numbering: ({ onBack }) => (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-blue-600 mb-4 hover:underline"><ChevronLeft size={16} />العودة</button>
      <h2 className="text-lg font-bold text-gray-900 mb-4">إعدادات الترقيم التسلسلي</h2>
      <div className="space-y-3">
        {[
          { label: "الفواتير", prefix: "INV-", start: "1001" },
          { label: "عروض الأسعار", prefix: "QUO-", start: "1001" },
          { label: "أوامر الشراء", prefix: "PO-", start: "1001" },
          { label: "الشحنات", prefix: "SHP-", start: "1001" },
          { label: "الرحلات", prefix: "TRP-", start: "1001" },
        ].map(item => (
          <div key={item.label} className="bg-white rounded-xl border border-gray-200 p-3">
            <p className="text-sm font-medium text-gray-800 mb-2">{item.label}</p>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-xs text-gray-500 mb-1 block">البادئة</label>
                <input defaultValue={item.prefix} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm" />
              </div>
              <div className="flex-1">
                <label className="text-xs text-gray-500 mb-1 block">يبدأ من</label>
                <input defaultValue={item.start} className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm" />
              </div>
            </div>
          </div>
        ))}
        <button className="w-full bg-blue-600 text-white py-2.5 rounded-xl text-sm font-medium">حفظ الإعدادات</button>
      </div>
    </div>
  ),
};

export default function SystemSettingsPage() {
  const [selected, setSelected] = useState<string | null>(null);

  if (selected && sectionForms[selected]) {
    const Form = sectionForms[selected];
    return <Form onBack={() => setSelected(null)} />;
  }

  if (selected) {
    const section = sections.find(s => s.id === selected)!;
    const Icon = section.icon;
    return (
      <div className="p-4 max-w-2xl mx-auto" dir="rtl">
        <button onClick={() => setSelected(null)} className="flex items-center gap-2 text-sm text-blue-600 mb-4 hover:underline"><ChevronLeft size={16} />العودة</button>
        <div className="flex items-center gap-3 mb-5">
          <div className={`w-12 h-12 rounded-xl ${section.bg} flex items-center justify-center`}>
            <Icon size={24} className={section.color} />
          </div>
          <h2 className="text-lg font-bold text-gray-900">{section.name}</h2>
        </div>
        <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600">{section.description}</div>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-900">الإعدادات</h1>
        <p className="text-sm text-gray-500 mt-0.5">إدارة إعدادات المنصة والتكاملات</p>
      </div>

      {/* Status summary */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-green-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-green-700">{sections.filter(s => s.status === "configured").length}</p>
          <p className="text-xs text-green-600">مُهيَّأ</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-amber-700">{sections.filter(s => s.status === "partial").length}</p>
          <p className="text-xs text-amber-600">جزئي</p>
        </div>
        <div className="bg-red-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-red-700">{sections.filter(s => s.status === "not_configured").length}</p>
          <p className="text-xs text-red-600">غير مُهيَّأ</p>
        </div>
      </div>

      <div className="space-y-3">
        {sections.map(section => {
          const Icon = section.icon;
          const status = statusConfig[section.status];
          return (
            <button
              key={section.id}
              onClick={() => setSelected(section.id)}
              className="w-full bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-4 hover:border-blue-300 hover:shadow-md transition-all text-right active:scale-[0.98]"
            >
              <div className={`w-12 h-12 rounded-xl ${section.bg} flex items-center justify-center shrink-0`}>
                <Icon size={22} className={section.color} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <p className="font-semibold text-gray-900 text-sm">{section.name}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${status.bg} ${status.color}`}>{status.label}</span>
                </div>
                <p className="text-xs text-gray-400 truncate">{section.description}</p>
              </div>
              <ChevronLeft size={16} className="text-gray-300 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
