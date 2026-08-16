import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ChevronLeft,
  Clock,
  ExternalLink,
  Link2,
  ShieldCheck,
  Zap,
} from "lucide-react";

/**
 * Sovereign bridge registry.
 *
 * This is intentionally a configuration inventory, not a health dashboard.
 * A bridge may be known to HRB without being configured, reachable, or approved
 * to process a tenant's data. Live health is shown only after a tenant-scoped,
 * audited server-side probe exists for that adapter.
 */
type BridgeStatus = "NOT_CONFIGURED" | "PLANNED";
type Bridge = {
  id: string;
  name: string;
  nameAr: string;
  protocol: "HTTP_REST" | "GRPC" | "NATS" | "ARROW_FLIGHT" | "WEBHOOK";
  category: "SYNC" | "ASYNC" | "STREAM" | "LEGACY";
  status: BridgeStatus;
  setupUrl?: string;
  requiredConfiguration?: string;
};

const PROTOCOL_COLORS: Record<Bridge["protocol"], string> = {
  HTTP_REST: "bg-orange-500/20 text-orange-400",
  GRPC: "bg-blue-500/20 text-blue-400",
  NATS: "bg-purple-500/20 text-purple-400",
  ARROW_FLIGHT: "bg-cyan-500/20 text-cyan-400",
  WEBHOOK: "bg-yellow-500/20 text-yellow-400",
};

const CATEGORY_COLORS: Record<Bridge["category"], string> = {
  SYNC: "border-blue-500/40 bg-blue-500/5",
  ASYNC: "border-purple-500/40 bg-purple-500/5",
  STREAM: "border-cyan-500/40 bg-cyan-500/5",
  LEGACY: "border-orange-500/40 bg-orange-500/5",
};

const BRIDGES: readonly Bridge[] = [
  { id: "zatca", name: "ZATCA", nameAr: "هيئة الزكاة والضريبة", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://zatca.gov.sa/ar/E-Invoicing/Pages/default.aspx", requiredConfiguration: "ZATCA_API_URL + اعتماد وشهادة معتمدان" },
  { id: "tga", name: "TGA", nameAr: "هيئة النقل", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://www.tga.gov.sa", requiredConfiguration: "اعتماد شريك رسمي" },
  { id: "nafath", name: "Nafath", nameAr: "نفاذ — التحقق الوطني", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://nafath.sa", requiredConfiguration: "اعتماد نفاذ" },
  { id: "elm", name: "Elm", nameAr: "علم — الهوية الرقمية", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://www.elm.sa", requiredConfiguration: "عقد علم" },
  { id: "google_maps", name: "Google Maps", nameAr: "خرائط Google", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://console.cloud.google.com/apis/library/maps-backend.googleapis.com", requiredConfiguration: "مفتاح خادم وBrowser key مقيّدان" },
  { id: "microsoft", name: "Microsoft", nameAr: "تسجيل Microsoft", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", requiredConfiguration: "OAuth Provider + Client Secret runtime" },
  { id: "n8n", name: "n8n", nameAr: "أتمتة n8n", protocol: "WEBHOOK", category: "LEGACY", status: "NOT_CONFIGURED", requiredConfiguration: "تدفق مخول وWebhook مُراقب" },
  { id: "insurance", name: "Insurance API", nameAr: "تأمين البضائع", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", requiredConfiguration: "شريك تأميني معتمد" },
  { id: "gps_traccar", name: "GPS Traccar", nameAr: "تتبع GPS", protocol: "HTTP_REST", category: "LEGACY", status: "NOT_CONFIGURED", setupUrl: "https://www.traccar.org", requiredConfiguration: "خادم داخل النطاق المعتمد" },
  { id: "grpc_logistics", name: "gRPC Logistics", nameAr: "gRPC اللوجستيات", protocol: "GRPC", category: "SYNC", status: "PLANNED" },
  { id: "nats_events", name: "NATS JetStream", nameAr: "NATS الأحداث", protocol: "NATS", category: "ASYNC", status: "PLANNED" },
  { id: "arrow_flight", name: "Arrow Flight", nameAr: "Arrow Flight البيانات", protocol: "ARROW_FLIGHT", category: "STREAM", status: "PLANNED" },
];

const STATUS_COPY: Record<BridgeStatus, { label: string; className: string }> = {
  NOT_CONFIGURED: { label: "غير مهيأ", className: "bg-amber-500/20 text-amber-300" },
  PLANNED: { label: "مخطط", className: "bg-slate-500/20 text-slate-300" },
};

export default function BridgesPage() {
  const navigate = useNavigate();
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | Bridge["category"]>("ALL");
  const filtered = useMemo(
    () => categoryFilter === "ALL" ? BRIDGES : BRIDGES.filter(bridge => bridge.category === categoryFilter),
    [categoryFilter],
  );
  const notConfiguredCount = BRIDGES.filter(bridge => bridge.status === "NOT_CONFIGURED").length;

  return (
    <div className="min-h-screen bg-[#0a0f1e] p-4 text-white md:p-8" dir="rtl">
      <header className="mb-6 flex items-center gap-3">
        <button type="button" onClick={() => navigate("/owner")} className="rounded-lg bg-white/10 p-2 transition-colors hover:bg-white/15" aria-label="العودة">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700">
          <Zap className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold">سجل الجسور السيادية</h1>
          <p className="text-xs text-gray-400">جرد تكاملات معتمد — لا يعرض صحة اتصال أو زمن استجابة بلا فحص خادم موثق</p>
        </div>
      </header>

      <section className="mb-5 flex gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-amber-100">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <p>لا تعني معرفة الجسر أن بيانات المستأجر تنتقل إليه. كل الجسور أدناه غير مهيأة أو مخططة، ويستلزم تفعيل أي منها اعتماداً مفوضاً وفحصاً خادمياً مقيداً بالمستأجر وسجل تدقيق.</p>
      </section>

      <section className="mb-6 grid grid-cols-3 gap-3">
        {[
          { label: "إجمالي الجسور", count: BRIDGES.length, className: "bg-white/5" },
          { label: "غير مهيأ", count: notConfiguredCount, className: "bg-amber-500/10" },
          { label: "مخطط", count: BRIDGES.length - notConfiguredCount, className: "bg-slate-500/10" },
        ].map(stat => (
          <div key={stat.label} className={`${stat.className} rounded-xl border border-white/10 p-3 text-center`}>
            <div className="text-xl font-bold">{stat.count}</div>
            <div className="text-xs text-gray-400">{stat.label}</div>
          </div>
        ))}
      </section>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="تصنيف الجسور">
        {(["ALL", "LEGACY", "SYNC", "ASYNC", "STREAM"] as const).map(category => (
          <button
            type="button"
            key={category}
            onClick={() => setCategoryFilter(category)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${categoryFilter === category ? "bg-blue-600 text-white" : "bg-white/10 text-gray-300 hover:bg-white/15"}`}
          >
            {category === "ALL" ? "الكل" : category}
          </button>
        ))}
      </nav>

      <div className="space-y-3">
        {filtered.map(bridge => {
          const status = STATUS_COPY[bridge.status];
          return (
            <article key={bridge.id} className={`rounded-xl border p-4 ${CATEGORY_COLORS[bridge.category]}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-medium text-white">{bridge.nameAr}</span>
                    <span className="text-xs text-gray-500">{bridge.name}</span>
                    <span className={`rounded px-1.5 py-0.5 text-xs ${PROTOCOL_COLORS[bridge.protocol]}`}>{bridge.protocol}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-gray-300">{bridge.category}</span>
                  </div>
                  {bridge.requiredConfiguration && <p className="mt-2 text-xs leading-5 text-gray-400">المتطلب: {bridge.requiredConfiguration}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {bridge.setupUrl && (
                    <a href={bridge.setupUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-white/10 p-1.5 transition-colors hover:bg-white/15" aria-label={`فتح إعداد ${bridge.nameAr}`}>
                      <ExternalLink className="h-3 w-3 text-gray-300" />
                    </a>
                  )}
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs ${status.className}`}><Clock className="h-3 w-3" />{status.label}</span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <footer className="mt-6 flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-gray-400">
        <ShieldCheck className="h-4 w-4 shrink-0 text-blue-300" />
        سجل سيادي ثابت. تُضاف حالة حيّة فقط بعد وجود واجهة حالة خادمية موثقة وعزل مستأجر واختبار قبول.
      </footer>
    </div>
  );
}
