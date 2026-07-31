import { useState } from "react";
import HRBLayout from "@/components/HRBLayout";
import { trpc } from "@/lib/trpc";
import { CheckCircle, AlertCircle, XCircle, ExternalLink, ChevronDown, ChevronUp, Zap } from "lucide-react";

const SECTORS = [
  { name: "لوجستيات عامة", readiness: 88, done: ["إدارة الشحنات","تتبع المركبات","إدارة العملاء"], missing: ["تتبع GPS حي","تأمين البضائع"] },
  { name: "تجزئة وتوزيع", readiness: 75, done: ["إدارة الطلبات","الفواتير الإلكترونية"], missing: ["تكامل POS","إدارة المخزون المتقدم"] },
  { name: "قطع غيار", readiness: 82, done: ["مخزون قطع الغيار","تنبيهات المخزون المنخفض"], missing: ["طلبات الشراء التلقائية"] },
  { name: "مقاولات", readiness: 60, done: ["إدارة المشاريع الأساسية"], missing: ["جداول العمل","تتبع المعدات","تقارير التقدم"] },
  { name: "مكاتب خدمات", readiness: 70, done: ["إدارة العملاء","الفواتير"], missing: ["جدولة المواعيد","CRM متقدم"] },
  { name: "مزارع ومواشي", readiness: 45, done: ["التسجيل الأساسي"], missing: ["تتبع المحاصيل","إدارة الثروة الحيوانية","التقارير الزراعية"] },
];

const INTEGRATIONS = [
  { name: "ZATCA", nameAr: "هيئة الزكاة والضريبة", category: "حكومي", status: "pending", url: "https://zatca.gov.sa/ar/E-Invoicing/Pages/default.aspx", env: "ZATCA_API_KEY", desc: "الفوترة الإلكترونية" },
  { name: "Google Maps", nameAr: "خرائط جوجل", category: "خرائط", status: "pending", url: "https://console.cloud.google.com/apis/library/maps-backend.googleapis.com", env: "GOOGLE_MAPS_KEY", desc: "تتبع GPS وخرائط التوصيل" },
  { name: "OpenAI", nameAr: "الذكاء الاصطناعي", category: "ذكاء اصطناعي", status: "active", url: "https://platform.openai.com/api-keys", env: "OPENAI_API_KEY", desc: "تحليل البيانات والتوصيات" },
  { name: "n8n", nameAr: "أتمتة العمليات", category: "أتمتة", status: "active", url: "https://n8n.io", env: "N8N_API_KEY", desc: "أتمتة سير العمل" },
  { name: "Moyasar", nameAr: "بوابة الدفع", category: "مدفوعات", status: "pending", url: "https://moyasar.com/ar/", env: "MOYASAR_API_KEY", desc: "معالجة المدفوعات" },
  { name: "WhatsApp", nameAr: "واتساب للأعمال", category: "تواصل", status: "pending", url: "https://business.whatsapp.com/", env: "WHATSAPP_TOKEN", desc: "إشعارات العملاء" },
  { name: "Nafath", nameAr: "نفاذ", category: "حكومي", status: "pending", url: "https://nafath.gov.sa/", env: "NAFATH_API_KEY", desc: "التحقق من الهوية الوطنية" },
  { name: "Traccar GPS", nameAr: "تتبع GPS", category: "تتبع", status: "pending", url: "https://www.traccar.org/", env: "TRACCAR_URL", desc: "تتبع المركبات لحظياً" },
];

const AXES = [
  { name: "قاعدة البيانات", score: 100, weight: 15, detail: "50 مركبة + 50 موظف + 50 عميل + 150 شحنة + 50 فاتورة + 50 قطعة غيار + 50 رحلة" },
  { name: "واجهة API", score: 92, weight: 15, detail: "9 routers tRPC + 30+ procedure — جميعها تعمل" },
  { name: "الواجهة الأمامية", score: 95, weight: 10, detail: "10 صفحات + HRBLayout + تصميم احترافي RTL" },
  { name: "الأمن والحوكمة", score: 85, weight: 15, detail: "JWT + RBAC + PDPL — ينقص: AES-256 للبيانات الحساسة" },
  { name: "الاختبارات", score: 90, weight: 10, detail: "اختبارات تسجيل الخروج + قاعدة البيانات" },
  { name: "الأداء", score: 85, weight: 5, detail: "Vite + tRPC + lazy loading — ينقص: Redis cache" },
  { name: "البنية التحتية", score: 90, weight: 5, detail: "WebDev دائم + DB + S3 — جاهز للنشر" },
  { name: "الامتثال النظامي", score: 80, weight: 10, detail: "PDPL جزئي — ينقص: سجل التدقيق الكامل" },
  { name: "التكاملات الخارجية", score: 35, weight: 5, detail: "OpenAI + n8n مفعّلان — ينقص: ZATCA، GPS، WhatsApp، Moyasar" },
  { name: "دورة الأعمال", score: 75, weight: 10, detail: "الشحنات + الفواتير + الرحلات — ينقص: التأمين الذكي، OTP التسليم" },
];

const totalScore = Math.round(AXES.reduce((acc, a) => acc + (a.score * a.weight / 100), 0));

export default function ReadinessPage() {
  const [expandedAxis, setExpandedAxis] = useState<number | null>(null);
  const { data } = trpc.dashboard.stats.useQuery();

  const getScoreColor = (score: number) => score >= 90 ? "text-green-400" : score >= 70 ? "text-yellow-400" : "text-red-400";
  const getScoreBg = (score: number) => score >= 90 ? "bg-green-400" : score >= 70 ? "bg-yellow-400" : "bg-red-400";

  return (
    <HRBLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">جاهزية الإطلاق التجاري</h1>
          <p className="text-muted-foreground text-sm mt-1">تقييم شامل لمنصة HRB Engine — 10 محاور</p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Center: Sectors */}
          <div className="xl:col-span-2 space-y-4">
            <h2 className="font-semibold text-foreground">جاهزية القطاعات</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SECTORS.map((sector) => (
                <div key={sector.name} className="hrb-card p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-foreground">{sector.name}</h3>
                    <span className={`text-lg font-bold ${getScoreColor(sector.readiness)}`}>{sector.readiness}%</span>
                  </div>
                  <div className="w-full h-2 bg-secondary rounded-full mb-3">
                    <div className={`h-2 rounded-full ${getScoreBg(sector.readiness)} transition-all`} style={{ width: `${sector.readiness}%` }} />
                  </div>
                  <div className="space-y-1">
                    {sector.done.map(d => (
                      <div key={d} className="flex items-center gap-1.5 text-xs text-green-400">
                        <CheckCircle size={11} /> {d}
                      </div>
                    ))}
                    {sector.missing.map(m => (
                      <div key={m} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <AlertCircle size={11} className="text-yellow-400/60" /> {m}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Integrations */}
            <h2 className="font-semibold text-foreground pt-2">موصلات التكامل</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {INTEGRATIONS.map((intg) => (
                <div key={intg.name} className="hrb-card p-4 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-foreground text-sm">{intg.nameAr}</span>
                      <span className={`px-1.5 py-0.5 rounded text-xs ${intg.status === 'active' ? 'bg-green-400/10 text-green-400' : 'bg-yellow-400/10 text-yellow-400'}`}>
                        {intg.status === 'active' ? 'مفعّل' : 'معلق'}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{intg.desc}</p>
                    <p className="text-xs text-primary/60 font-mono mt-1">{intg.env}</p>
                  </div>
                  <a href={intg.url} target="_blank" rel="noopener noreferrer"
                    className="shrink-0 p-2 rounded-lg bg-primary/10 hover:bg-primary/20 transition-colors text-primary">
                    <ExternalLink size={15} />
                  </a>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Score Counter */}
          <div className="space-y-4">
            {/* Overall Score */}
            <div className="hrb-card p-6 text-center">
              <div className="w-24 h-24 rounded-full border-4 border-primary/30 flex items-center justify-center mx-auto mb-3 relative">
                <div className="absolute inset-0 rounded-full" style={{ background: `conic-gradient(oklch(0.62 0.22 255) ${totalScore * 3.6}deg, oklch(0.22 0.02 240) 0deg)` }} />
                <div className="relative w-16 h-16 rounded-full bg-card flex items-center justify-center">
                  <span className="text-2xl font-bold text-primary">{totalScore}</span>
                </div>
              </div>
              <p className="font-bold text-foreground">الجاهزية الإجمالية</p>
              <p className="text-sm text-muted-foreground mt-1">من 100 نقطة</p>
            </div>

            {/* Axes */}
            <div className="hrb-card overflow-hidden">
              <div className="p-4 border-b border-border">
                <h3 className="font-semibold text-foreground text-sm">المحاور العشرة</h3>
              </div>
              <div className="divide-y divide-border">
                {AXES.map((axis, i) => (
                  <div key={axis.name}>
                    <button
                      onClick={() => setExpandedAxis(expandedAxis === i ? null : i)}
                      className="w-full flex items-center justify-between px-4 py-3 hover:bg-secondary/30 transition-colors"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="text-xs text-muted-foreground w-4">{i + 1}</span>
                        <span className="text-sm text-foreground truncate">{axis.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-sm font-bold ${getScoreColor(axis.score)}`}>{axis.score}%</span>
                        {expandedAxis === i ? <ChevronUp size={14} className="text-muted-foreground" /> : <ChevronDown size={14} className="text-muted-foreground" />}
                      </div>
                    </button>
                    {expandedAxis === i && (
                      <div className="px-4 pb-3 bg-secondary/20">
                        <div className="w-full h-1.5 bg-secondary rounded-full mb-2">
                          <div className={`h-1.5 rounded-full ${getScoreBg(axis.score)}`} style={{ width: `${axis.score}%` }} />
                        </div>
                        <p className="text-xs text-muted-foreground">{axis.detail}</p>
                        <p className="text-xs text-primary/60 mt-1">الوزن: {axis.weight}%</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </HRBLayout>
  );
}

