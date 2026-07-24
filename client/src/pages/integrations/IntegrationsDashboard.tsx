import { Plug, CheckCircle, XCircle, Clock } from 'lucide-react';

const adapters = [
  { id: 'n8n', name: 'n8n Automation', description: 'أتمتة العمليات والتكاملات', status: 'disabled' as const, envKey: 'N8N_WEBHOOK_URL' },
  { id: 'whatsapp', name: 'WhatsApp Business', description: 'إشعارات العملاء والسائقين', status: 'disabled' as const, envKey: 'WHATSAPP_API_KEY' },
  { id: 'zatca', name: 'ZATCA (الفوترة الإلكترونية)', description: 'الربط مع هيئة الزكاة والضريبة', status: 'disabled' as const, envKey: 'ZATCA_API_KEY' },
  { id: 'tga', name: 'TGA (هيئة النقل)', description: 'الربط مع الهيئة العامة للنقل', status: 'disabled' as const, envKey: 'TGA_API_KEY' },
  { id: 'gps', name: 'GPS Tracker', description: 'تتبع المركبات عبر أجهزة GPS', status: 'disabled' as const, envKey: 'GPS_PROVIDER_KEY' },
  { id: 'smtp', name: 'SMTP (البريد)', description: 'إرسال OTP والإشعارات عبر البريد', status: 'disabled' as const, envKey: 'SMTP_HOST' },
  { id: 'sms', name: 'SMS Gateway', description: 'إرسال رسائل SMS للسائقين والعملاء', status: 'disabled' as const, envKey: 'SMS_API_KEY' },
  { id: 'insurance', name: 'تأمين البضائع', description: 'ربط وثيقة مسؤولية الناقل (1M ر.س)', status: 'disabled' as const, envKey: 'INSURANCE_API_KEY' },
  { id: 'maps', name: 'Google Maps', description: 'الخرائط والتوجيه والمسافات', status: 'disabled' as const, envKey: 'GOOGLE_MAPS_API_KEY' },
];

const statusConfig = {
  connected: { label: 'متصل', icon: CheckCircle, color: 'text-green-600 bg-green-50' },
  disabled: { label: 'غير مفعل', icon: XCircle, color: 'text-gray-500 bg-gray-50' },
  pending: { label: 'بانتظار الإعداد', icon: Clock, color: 'text-yellow-600 bg-yellow-50' },
};

export default function IntegrationsDashboard() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Plug className="w-6 h-6 text-blue-600" />التكاملات والربط</h1>
      <p className="text-sm text-gray-500">جميع التكاملات معطلة افتراضياً. لتفعيل أي تكامل، أضف مفتاح API المطلوب في متغيرات البيئة.</p>
      <div className="grid gap-3">
        {adapters.map(a => {
          const cfg = statusConfig[a.status];
          return (
            <div key={a.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${cfg.color}`}><cfg.icon className="w-5 h-5" /></div>
              <div className="flex-1"><h3 className="font-medium text-sm">{a.name}</h3><p className="text-xs text-gray-500">{a.description}</p></div>
              <div className="text-left"><span className={`text-xs font-medium px-2 py-1 rounded-full ${cfg.color}`}>{cfg.label}</span><p className="text-[10px] text-gray-400 mt-1 font-mono">{a.envKey}</p></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
