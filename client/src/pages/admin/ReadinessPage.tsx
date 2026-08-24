/**
 * /admin/readiness — عداد جاهزية الإطلاق التجاري
 * Layout: شرائح 6 قطاعات بالوسط + عداد جاهزية بالجانب الأيسر
 * أزرار تكامل ذكية تأخذ للمكان الصحيح
 */
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Shield,
  Database,
  Globe,
  Zap,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  BarChart3,
  Server,
  Activity,
  Lock,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Truck,
  ShoppingCart,
  Settings,
  HardHat,
  Building2,
  Leaf,
  ArrowLeft,
  X,
  MapPin,
  Cpu,
  Brain,
  Webhook,
  Satellite,
  MessageSquare,
  FileText,
  CreditCard,
  Package,
} from "lucide-react";

// ── Types ──
interface AxisData {
  score: number;
  weight: number;
  details: Record<string, unknown>;
}
interface ReadinessData {
  overallScore: number;
  axes: Record<string, AxisData>;
  criticalPath: string[];
  generatedAt: string;
  responseTimeMs: number;
}

// ── Sector Slides ──
const SECTORS = [
  {
    id: "logistics",
    label: "اللوجستيات والنقل",
    icon: Truck,
    color: "from-[#001a4d] to-[#0052FF]",
    accent: "#60A5FA",
    points: [
      "تتبع GPS فوري",
      "بوليصة شحن رقمية",
      "تأمين مليون ريال",
      "توقيع إلكتروني",
    ],
    missing: ["ربط GPS حقيقي", "API شركة التأمين", "بوابة TGA"],
    readiness: 85,
  },
  {
    id: "retail",
    label: "السوبرماركت والتجزئة",
    icon: ShoppingCart,
    color: "from-[#064e3b] to-[#059669]",
    accent: "#6EE7B7",
    points: [
      "كاشير متعدد الفروع",
      "مخزون آني",
      "تقارير مبيعات",
      "إدارة موردين",
    ],
    missing: ["بوابة دفع إلكتروني", "ربط ZATCA فوترة"],
    readiness: 70,
  },
  {
    id: "spareparts",
    label: "قطع الغيار والصيانة",
    icon: Settings,
    color: "from-[#431407] to-[#ea580c]",
    accent: "#FED7AA",
    points: [
      "باركود وQR",
      "طلبات صيانة رقمية",
      "فاتورة إلكترونية",
      "تاريخ المركبة",
    ],
    missing: ["ZATCA Phase 2", "ربط موردين خارجيين"],
    readiness: 72,
  },
  {
    id: "contractors",
    label: "شركات المقاولات",
    icon: HardHat,
    color: "from-[#1c1917] to-[#ca8a04]",
    accent: "#FDE68A",
    points: ["عقود رقمية", "تتبع تكاليف", "مقاولين فرعيين", "تقارير يومية"],
    missing: ["ربط وزارة الشؤون البلدية", "نظام المناقصات"],
    readiness: 68,
  },
  {
    id: "offices",
    label: "المكاتب والخدمات",
    icon: Building2,
    color: "from-[#1e1b4b] to-[#7c3aed]",
    accent: "#C4B5FD",
    points: ["CRM متكامل", "جدولة مواعيد", "رواتب وحضور", "تقارير أداء"],
    missing: ["تكامل Zoom/Teams", "بوابة العمل والتأشيرات"],
    readiness: 75,
  },
  {
    id: "farms",
    label: "المزارع والإنتاج الزراعي",
    icon: Leaf,
    color: "from-[#052e16] to-[#16a34a]",
    accent: "#86EFAC",
    points: [
      "تتبع المحاصيل",
      "مخزون المنتجات",
      "تسعير وفواتير",
      "تحليل تكاليف",
    ],
    missing: ["ربط وزارة البيئة", "أسواق الجملة الرقمية"],
    readiness: 60,
  },
];

// ── Integration Actions ──
const INTEGRATIONS = [
  {
    id: "google_maps",
    label: "خريطة Google",
    icon: MapPin,
    color: "bg-red-50 border-red-100 text-red-700",
    status: "missing",
    action: "get_key",
    url: "https://console.cloud.google.com/apis/library/maps-backend.googleapis.com",
    guide: "اضغط لفتح Google Cloud Console → فعّل Maps API → انسخ المفتاح",
    envKey: "VITE_GOOGLE_MAPS_KEY",
  },
  {
    id: "openai",
    label: "ذكاء اصطناعي OpenAI",
    icon: Brain,
    color: "bg-purple-50 border-purple-100 text-purple-700",
    status: "missing",
    action: "get_key",
    url: "https://platform.openai.com/api-keys",
    guide: "اضغط لفتح OpenAI Platform → Create new secret key → انسخ المفتاح",
    envKey: "OPENAI_API_KEY",
  },
  {
    id: "n8n",
    label: "أتمتة n8n",
    icon: Webhook,
    color: "bg-orange-50 border-orange-100 text-orange-700",
    status: "missing",
    action: "configure",
    url: "https://n8n.io/cloud/",
    guide: "اضغط لفتح n8n Cloud → أنشئ Workflow → انسخ Webhook URL",
    envKey: "N8N_WEBHOOK_URL",
  },
  {
    id: "gps_tracker",
    label: "تتبع GPS",
    icon: Satellite,
    color: "bg-blue-50 border-blue-100 text-blue-700",
    status: "missing",
    action: "configure",
    url: "https://www.traccar.org/",
    guide: "اضغط لفتح Traccar → ثبّت السيرفر → أضف الأجهزة",
    envKey: "GPS_SERVER_URL",
  },
  {
    id: "whatsapp",
    label: "WhatsApp Business",
    icon: MessageSquare,
    color: "bg-green-50 border-green-100 text-green-700",
    status: "missing",
    action: "get_key",
    url: "https://business.whatsapp.com/products/business-platform",
    guide: "اضغط لفتح Meta Business → أنشئ تطبيق → احصل على Access Token",
    envKey: "WHATSAPP_TOKEN",
  },
  {
    id: "zatca",
    label: "ZATCA الفوترة",
    icon: FileText,
    color: "bg-yellow-50 border-yellow-100 text-yellow-700",
    status: "pending",
    action: "configure",
    url: "https://fatoora.zatca.gov.sa/",
    guide: "اضغط لفتح بوابة فاتورة → سجّل المنشأة → احصل على شهادة التوقيع",
    envKey: "ZATCA_CERT",
  },
  {
    id: "payment",
    label: "بوابة دفع (Moyasar)",
    icon: CreditCard,
    color: "bg-indigo-50 border-indigo-100 text-indigo-700",
    status: "missing",
    action: "get_key",
    url: "https://dashboard.moyasar.com/",
    guide: "اضغط لفتح Moyasar Dashboard → API Keys → انسخ المفتاح",
    envKey: "MOYASAR_API_KEY",
  },
  {
    id: "tga",
    label: "هيئة النقل TGA",
    icon: Truck,
    color: "bg-cyan-50 border-cyan-100 text-cyan-700",
    status: "pending",
    action: "configure",
    url: "https://www.tga.gov.sa/",
    guide: "اضغط لفتح بوابة TGA → سجّل الترخيص → ربط API النقل",
    envKey: "TGA_LICENSE_KEY",
  },
];

// ── Axis Meta ──
const AXIS_META: Record<
  string,
  { label: string; icon: React.ElementType; color: string }
> = {
  db: { label: "قاعدة البيانات", icon: Database, color: "text-blue-600" },
  api: { label: "واجهة API", icon: Server, color: "text-indigo-600" },
  frontend: { label: "الواجهة الأمامية", icon: Cpu, color: "text-purple-600" },
  security: { label: "الأمن والحوكمة", icon: Lock, color: "text-red-600" },
  tests: { label: "الاختبارات", icon: CheckCircle2, color: "text-green-600" },
  performance: { label: "الأداء", icon: Activity, color: "text-yellow-600" },
  infrastructure: {
    label: "البنية التحتية",
    icon: Globe,
    color: "text-cyan-600",
  },
  compliance: {
    label: "الامتثال النظامي",
    icon: Shield,
    color: "text-emerald-600",
  },
  integrations: { label: "التكاملات", icon: Zap, color: "text-orange-600" },
  businessCycle: {
    label: "دورة الأعمال",
    icon: TrendingUp,
    color: "text-pink-600",
  },
};

// ── Score Ring ──
function ScoreRing({ score, size = 72 }: { score: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const color = score >= 80 ? "#10b981" : score >= 60 ? "#f59e0b" : "#ef4444";
  return (
    <svg width={size} height={size} className="rotate-[-90deg]">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#e5e7eb"
        strokeWidth={5}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={5}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        style={{ transition: "stroke-dasharray 1.2s ease" }}
      />
    </svg>
  );
}

// ── Sector Slide Card ──
function SectorSlide({
  sector,
  active,
}: {
  sector: (typeof SECTORS)[0];
  active: boolean;
}) {
  const Icon = sector.icon;
  const sc = sector.readiness;
  const tc =
    sc >= 80 ? "text-green-400" : sc >= 60 ? "text-amber-400" : "text-red-400";
  return (
    <div
      className={`rounded-2xl overflow-hidden transition-all duration-500 ${active ? "ring-2 ring-white/40 scale-100" : "scale-95 opacity-70"}`}
    >
      <div className={`bg-gradient-to-br ${sector.color} p-5 h-full`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
              <Icon size={18} className="text-white" />
            </div>
            <span className="text-sm font-black text-white">
              {sector.label}
            </span>
          </div>
          <span className={`text-xl font-black ${tc}`}>{sc}%</span>
        </div>
        {/* Progress */}
        <div className="h-1.5 bg-white/20 rounded-full mb-4 overflow-hidden">
          <div
            className="h-full rounded-full bg-white/70 transition-all duration-1000"
            style={{ width: `${sc}%` }}
          />
        </div>
        {/* Points */}
        <div className="grid grid-cols-2 gap-1.5 mb-3">
          {sector.points.map((p, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 bg-white/10 rounded-lg px-2 py-1.5"
            >
              <CheckCircle2
                size={10}
                style={{ color: sector.accent }}
                className="shrink-0"
              />
              <span className="text-[10px] text-white/90">{p}</span>
            </div>
          ))}
        </div>
        {/* Missing */}
        <div className="space-y-1">
          <p className="text-[10px] text-white/50 font-bold uppercase tracking-wider">
            ينقص:
          </p>
          {sector.missing.map((m, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <AlertTriangle size={9} className="text-amber-400 shrink-0" />
              <span className="text-[10px] text-white/70">{m}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Integration Button ──
function IntegrationBtn({ item }: { item: (typeof INTEGRATIONS)[0] }) {
  const [showGuide, setShowGuide] = useState(false);
  const Icon = item.icon;
  return (
    <div className={`rounded-xl border p-3 ${item.color}`}>
      <div className="flex items-center gap-2 mb-2">
        <Icon size={14} className="shrink-0" />
        <span className="text-xs font-bold flex-1">{item.label}</span>
        <span
          className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${item.status === "pending" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-600"}`}
        >
          {item.status === "pending" ? "معلق" : "غير مربوط"}
        </span>
      </div>
      <div className="flex gap-1.5">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex items-center justify-center gap-1 py-1.5 bg-white rounded-lg text-[10px] font-bold border border-current/20 hover:shadow-sm transition-all"
        >
          <ExternalLink size={10} /> اربط الآن
        </a>
        <button
          onClick={() => setShowGuide((g) => !g)}
          className="px-2 py-1.5 bg-white/60 rounded-lg text-[10px] font-bold border border-current/20 hover:bg-white transition-all"
        >
          {showGuide ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
        </button>
      </div>
      {showGuide && (
        <div className="mt-2 p-2 bg-white/60 rounded-lg">
          <p className="text-[10px] text-gray-700 leading-relaxed">
            {item.guide}
          </p>
          <p className="text-[9px] text-gray-400 mt-1 font-mono">
            {item.envKey}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Main Page ──
export default function ReadinessPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<ReadinessData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSlide, setActiveSlide] = useState(0);
  const [expandedAxis, setExpandedAxis] = useState<string | null>(null);

  const fetchReadiness = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/readiness", {
        credentials: "include",
      });
      if (res.ok) setData(await res.json());
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReadiness();
  }, [fetchReadiness]);

  // Auto-advance slides
  useEffect(() => {
    const t = setInterval(
      () => setActiveSlide((s) => (s + 1) % SECTORS.length),
      4000,
    );
    return () => clearInterval(t);
  }, []);

  const overall = data?.overallScore ?? 0;
  const overallLabel =
    overall >= 80
      ? "جاهز للإطلاق"
      : overall >= 60
        ? "قيد التطوير"
        : "يحتاج عمل";
  const overallColor =
    overall >= 80
      ? "text-green-600"
      : overall >= 60
        ? "text-amber-600"
        : "text-red-600";

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      {/* ── Header ── */}
      <div className="bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/admin/platform")}
            className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
          >
            <ArrowLeft size={16} className="text-gray-600" />
          </button>
          <div>
            <h1 className="text-sm font-black text-gray-900 flex items-center gap-2">
              <BarChart3 size={16} className="text-blue-600" /> عداد جاهزية
              الإطلاق التجاري
            </h1>
            <p className="text-[10px] text-gray-400">
              {data
                ? `${data.responseTimeMs}ms • ${new Date(data.generatedAt).toLocaleTimeString("ar-SA")}`
                : "جاري التحميل..."}
            </p>
          </div>
        </div>
        <button
          onClick={fetchReadiness}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />{" "}
          تحديث
        </button>
      </div>

      {/* ── Main Layout: Slides (center) + Readiness Panel (left) ── */}
      <div className="flex flex-col lg:flex-row gap-4 p-4">
        {/* ════ CENTER: Sector Slides ════ */}
        <div className="flex-1 min-w-0">
          {/* Overall Score Bar */}
          <div className="bg-gradient-to-r from-[#001a4d] to-[#0052FF] rounded-2xl p-4 mb-4 text-white">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <ScoreRing score={overall} size={80} />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-xl font-black">
                    {loading ? "..." : overall}%
                  </span>
                </div>
              </div>
              <div className="flex-1">
                <p className="text-blue-200 text-[10px] font-bold uppercase tracking-wider">
                  الجاهزية الإجمالية
                </p>
                <p
                  className={`text-2xl font-black ${loading ? "text-white/50" : overallColor.replace("text-", "text-")}`}
                >
                  {loading ? "..." : overallLabel}
                </p>
                <p className="text-blue-200 text-xs mt-1">
                  {data
                    ? `${10 - data.criticalPath.length}/10 محاور اجتازت 70%`
                    : "10 محاور بمصادر حقيقية"}
                </p>
              </div>
              {data && data.criticalPath.length > 0 && (
                <div className="shrink-0 text-center bg-red-500/20 rounded-xl p-3">
                  <p className="text-2xl font-black text-red-300">
                    {data.criticalPath.length}
                  </p>
                  <p className="text-[10px] text-red-300">حرج</p>
                </div>
              )}
            </div>
          </div>

          {/* Sector Slides */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                <Package size={14} className="text-blue-600" /> حالة القطاعات
                الستة
              </h2>
              <div className="flex gap-1">
                {SECTORS.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveSlide(i)}
                    className={`rounded-full transition-all ${i === activeSlide ? "w-5 h-2 bg-blue-600" : "w-2 h-2 bg-gray-200"}`}
                  />
                ))}
              </div>
            </div>
            {/* Active slide */}
            <SectorSlide sector={SECTORS[activeSlide]} active={true} />
            {/* Mini grid of all sectors */}
            <div className="grid grid-cols-6 gap-1.5 mt-3">
              {SECTORS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <button
                    key={i}
                    onClick={() => setActiveSlide(i)}
                    className={`rounded-xl p-2 text-center transition-all ${i === activeSlide ? "bg-blue-50 border-2 border-blue-300" : "bg-gray-50 border border-gray-100 hover:bg-gray-100"}`}
                  >
                    <Icon
                      size={14}
                      className={`mx-auto mb-1 ${i === activeSlide ? "text-blue-600" : "text-gray-500"}`}
                    />
                    <p className="text-[9px] font-bold text-gray-700 leading-tight">
                      {s.label.split("و")[0]}
                    </p>
                    <p
                      className={`text-[10px] font-black mt-0.5 ${s.readiness >= 80 ? "text-green-600" : s.readiness >= 60 ? "text-amber-600" : "text-red-600"}`}
                    >
                      {s.readiness}%
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Integration Actions */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <h2 className="font-bold text-gray-900 text-sm flex items-center gap-2 mb-3">
              <Zap size={14} className="text-orange-500" /> موصلات التكامل —
              اضغط للربط الفعلي
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {INTEGRATIONS.map((item) => (
                <IntegrationBtn key={item.id} item={item} />
              ))}
            </div>
          </div>
        </div>

        {/* ════ RIGHT PANEL: Readiness Axes ════ */}
        <div className="w-full lg:w-72 shrink-0 space-y-3">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
            <h2 className="font-bold text-gray-900 text-sm flex items-center gap-2 mb-3">
              <BarChart3 size={14} className="text-blue-600" /> المحاور العشرة
            </h2>
            <div className="space-y-2">
              {data
                ? Object.entries(data.axes).map(([key, axis]) => {
                    const meta = AXIS_META[key] || {
                      label: key,
                      icon: BarChart3,
                      color: "text-gray-600",
                    };
                    const Icon = meta.icon;
                    const sc = axis.score;
                    const barColor =
                      sc >= 80
                        ? "bg-green-500"
                        : sc >= 60
                          ? "bg-amber-500"
                          : "bg-red-500";
                    const textColor =
                      sc >= 80
                        ? "text-green-600"
                        : sc >= 60
                          ? "text-amber-600"
                          : "text-red-600";
                    const isExpanded = expandedAxis === key;
                    return (
                      <div
                        key={key}
                        className="border border-gray-100 rounded-xl overflow-hidden"
                      >
                        <button
                          onClick={() =>
                            setExpandedAxis(isExpanded ? null : key)
                          }
                          className="w-full flex items-center gap-2 p-2.5 hover:bg-gray-50 transition-colors"
                        >
                          <Icon size={13} className={meta.color} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-gray-800 truncate">
                                {meta.label}
                              </span>
                              <span
                                className={`text-xs font-black ${textColor} ml-1`}
                              >
                                {sc}%
                              </span>
                            </div>
                            <div className="h-1 bg-gray-100 rounded-full mt-1 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor} transition-all duration-1000`}
                                style={{ width: `${sc}%` }}
                              />
                            </div>
                          </div>
                          {isExpanded ? (
                            <ChevronUp
                              size={10}
                              className="text-gray-400 shrink-0"
                            />
                          ) : (
                            <ChevronDown
                              size={10}
                              className="text-gray-400 shrink-0"
                            />
                          )}
                        </button>
                        {isExpanded && (
                          <div className="px-3 pb-3 bg-gray-50 space-y-1">
                            {Object.entries(axis.details)
                              .slice(0, 6)
                              .map(([k, v]) => (
                                <div
                                  key={k}
                                  className="flex items-center justify-between text-[10px]"
                                >
                                  <span className="text-gray-500">{k}</span>
                                  <span className="font-mono font-bold text-gray-700 truncate max-w-[55%] text-left">
                                    {typeof v === "boolean"
                                      ? v
                                        ? "✅"
                                        : "❌"
                                      : String(v)}
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                : Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-10 bg-gray-100 rounded-xl animate-pulse"
                    />
                  ))}
            </div>
          </div>

          {/* Critical Path */}
          {data && data.criticalPath.length > 0 && (
            <div className="bg-red-50 border border-red-100 rounded-2xl p-4">
              <h3 className="font-bold text-red-900 text-xs flex items-center gap-1.5 mb-2">
                <AlertTriangle size={12} className="text-red-500" /> المسار
                الحرج
              </h3>
              {data.criticalPath.map((key, i) => {
                const axis = data.axes[key];
                const meta = AXIS_META[key];
                return (
                  <div
                    key={i}
                    className="flex items-center gap-2 py-1.5 border-b border-red-100 last:border-0"
                  >
                    <span className="text-xs font-black text-red-500 w-4">
                      {i + 1}
                    </span>
                    <span className="text-xs text-gray-700 flex-1">
                      {meta?.label ?? key}
                    </span>
                    <span className="text-xs font-black text-red-600">
                      {axis?.score ?? 0}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {data && data.criticalPath.length === 0 && (
            <div className="bg-green-50 border border-green-100 rounded-2xl p-4 text-center">
              <CheckCircle2 size={24} className="text-green-500 mx-auto mb-1" />
              <p className="font-bold text-green-900 text-xs">
                جميع المحاور ✅
              </p>
              <p className="text-[10px] text-green-700">جاهز للإطلاق التجاري</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
