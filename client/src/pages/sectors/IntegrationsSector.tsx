import { useLocation } from "wouter";
import { 
  FileText, CreditCard, MessageSquare, Zap, Globe, 
  Activity, Settings, ChevronLeft, CheckCircle, AlertCircle, Clock
} from "lucide-react";

interface IntegrationCard {
  id: string;
  name: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  bg: string;
  status: "active" | "inactive" | "not_configured";
  route?: string;
}

const integrations: IntegrationCard[] = [
  {
    id: "zatca", name: "الفاتورة الإلكترونية ZATCA", description: "الربط مع هيئة الزكاة والدخل — المرحلة الثانية",
    icon: FileText, color: "text-teal-600", bg: "bg-teal-100", status: "not_configured", route: "/settings/payment-methods"
  },
  {
    id: "payment", name: "طرق الدفع", description: "Stripe، Tabby، Tamara، Tap، تحويل بنكي، نقدي",
    icon: CreditCard, color: "text-blue-600", bg: "bg-blue-100", status: "active", route: "/settings/payment-methods"
  },
  {
    id: "sms", name: "إعدادات SMS", description: "إرسال OTP وإشعارات العملاء",
    icon: MessageSquare, color: "text-green-600", bg: "bg-green-100", status: "not_configured", route: "/settings"
  },
  {
    id: "n8n", name: "n8n Automation", description: "أتمتة العمليات — 3 workflows نشطة",
    icon: Zap, color: "text-purple-600", bg: "bg-purple-100", status: "active"
  },
  {
    id: "api", name: "مفاتيح API", description: "تكاملات خارجية وربط الأنظمة",
    icon: Globe, color: "text-indigo-600", bg: "bg-indigo-100", status: "active", route: "/settings"
  },
  {
    id: "activity", name: "سجل النشاطات", description: "تتبع جميع العمليات والمستخدمين",
    icon: Activity, color: "text-orange-600", bg: "bg-orange-100", status: "active", route: "/settings/activity-log"
  },
  {
    id: "templates", name: "قوالب الطباعة", description: "تخصيص قوالب الفواتير والمستندات",
    icon: FileText, color: "text-pink-600", bg: "bg-pink-100", status: "active", route: "/settings/print-templates"
  },
  {
    id: "settings", name: "الإعدادات العامة", description: "SMTP، الترقيم، الضرائب، الحساب",
    icon: Settings, color: "text-slate-600", bg: "bg-slate-100", status: "active", route: "/settings"
  },
];

const statusConfig = {
  active: { label: "نشط", icon: CheckCircle, color: "text-green-600", bg: "bg-green-100" },
  inactive: { label: "معطّل", icon: Clock, color: "text-gray-500", bg: "bg-gray-100" },
  not_configured: { label: "غير مُهيَّأ", icon: AlertCircle, color: "text-red-500", bg: "bg-red-50" },
};

export default function IntegrationsSector() {
  const [, navigate] = useLocation();

  const handleCard = (card: IntegrationCard) => {
    if (card.route) navigate(card.route);
  };

  return (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-xl font-bold text-gray-900">التكاملات والإعدادات</h1>
        <p className="text-sm text-gray-500 mt-0.5">ربط الخدمات الخارجية وإدارة إعدادات المنصة</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-green-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-green-700">{integrations.filter(i => i.status === "active").length}</p>
          <p className="text-xs text-green-600">نشط</p>
        </div>
        <div className="bg-red-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-red-700">{integrations.filter(i => i.status === "not_configured").length}</p>
          <p className="text-xs text-red-600">يحتاج إعداد</p>
        </div>
        <div className="bg-blue-50 rounded-xl p-3 text-center">
          <p className="text-xl font-bold text-blue-700">{integrations.length}</p>
          <p className="text-xs text-blue-600">إجمالي</p>
        </div>
      </div>

      {/* Integration cards */}
      <div className="space-y-3">
        {integrations.map(card => {
          const Icon = card.icon;
          const status = statusConfig[card.status];
          const StatusIcon = status.icon;
          return (
            <button
              key={card.id}
              onClick={() => handleCard(card)}
              className="w-full bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-4 hover:border-blue-300 hover:shadow-md transition-all text-right active:scale-[0.98]"
            >
              <div className={`w-12 h-12 rounded-xl ${card.bg} flex items-center justify-center shrink-0`}>
                <Icon size={22} className={card.color} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <p className="font-semibold text-gray-900 text-sm">{card.name}</p>
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${status.bg} ${status.color}`}>
                    <StatusIcon size={10} />
                    {status.label}
                  </span>
                </div>
                <p className="text-xs text-gray-400 truncate">{card.description}</p>
              </div>
              <ChevronLeft size={16} className="text-gray-300 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
