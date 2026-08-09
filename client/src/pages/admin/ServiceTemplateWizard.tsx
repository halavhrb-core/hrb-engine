/**
 * ServiceTemplateWizard — قالب إنشاء خدمة جديدة
 * يسمح لمالك المنصة بإنشاء خدمة/قطاع جديد من قالب موحد
 * يولد تلقائياً: Navigation, Dashboard, RBAC, CRUD, Events, APIs
 */
import { useState } from "react";
import { useLocation } from "wouter";
import {
  Layers, ChevronLeft, ChevronRight, Check, Zap,
  LayoutDashboard, Shield, Database, Bell, FileText,
  Settings, Code, TestTube
} from "lucide-react";
import { HRBSectorShell } from "@/components/HRBSectorShell";

interface ServiceConfig {
  name: string;
  nameEn: string;
  icon: string;
  color: string;
  description: string;
  features: string[];
}

const FEATURE_OPTIONS = [
  { id: "dashboard", label: "لوحة تحكم", icon: LayoutDashboard, default: true },
  { id: "crud", label: "CRUD كامل", icon: Database, default: true },
  { id: "rbac", label: "صلاحيات RBAC", icon: Shield, default: true },
  { id: "search", label: "بحث وفلترة", icon: Settings, default: true },
  { id: "files", label: "رفع ملفات", icon: FileText, default: false },
  { id: "notifications", label: "إشعارات", icon: Bell, default: true },
  { id: "events", label: "أحداث Integration", icon: Zap, default: true },
  { id: "reports", label: "تقارير", icon: FileText, default: false },
  { id: "api", label: "API خارجي", icon: Code, default: false },
  { id: "tests", label: "اختبارات", icon: TestTube, default: true },
];

const COLORS = [
  { value: "blue", label: "أزرق", class: "from-blue-500 to-blue-700" },
  { value: "purple", label: "بنفسجي", class: "from-purple-500 to-purple-700" },
  { value: "green", label: "أخضر", class: "from-green-500 to-green-700" },
  { value: "amber", label: "ذهبي", class: "from-amber-500 to-amber-700" },
  { value: "red", label: "أحمر", class: "from-red-500 to-red-700" },
  { value: "cyan", label: "سماوي", class: "from-cyan-500 to-cyan-700" },
  { value: "orange", label: "برتقالي", class: "from-orange-500 to-orange-700" },
  { value: "rose", label: "وردي", class: "from-rose-500 to-rose-700" },
];

export default function ServiceTemplateWizard() {
  const [, navigate] = useLocation();
  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<ServiceConfig>({
    name: "",
    nameEn: "",
    icon: "📦",
    color: "blue",
    description: "",
    features: FEATURE_OPTIONS.filter(f => f.default).map(f => f.id),
  });
  const [generated, setGenerated] = useState(false);

  const totalSteps = 3;

  const handleGenerate = () => {
    // In production this would call a backend endpoint to scaffold the service
    setGenerated(true);
  };

  const toggleFeature = (id: string) => {
    setConfig(prev => ({
      ...prev,
      features: prev.features.includes(id)
        ? prev.features.filter(f => f !== id)
        : [...prev.features, id],
    }));
  };

  return (
    <HRBSectorShell
      title="إنشاء خدمة جديدة"
      subtitle="قالب موحد لإضافة قطاع أو خدمة"
      backHref="/admin/platform"
      backLabel="إدارة المنصة"
    >
      <div className="px-4 py-6 max-w-2xl mx-auto">
        {/* Progress */}
        <div className="flex items-center gap-2 mb-8">
          {[1, 2, 3].map((s) => (
            <div key={s} className="flex-1">
              <div className="h-1.5 rounded-full transition-all" style={{
                background: step >= s ? "oklch(0.42 0.22 264)" : "oklch(0.22 0.04 255)",
              }} />
              <p className="text-xs mt-1 text-center" style={{ color: step >= s ? "oklch(0.55 0.20 264)" : "oklch(0.50 0.01 240)" }}>
                {s === 1 ? "التعريف" : s === 2 ? "المميزات" : "التوليد"}
              </p>
            </div>
          ))}
        </div>

        {/* Step 1: Basic Info */}
        {step === 1 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-white">تعريف الخدمة</h3>
            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium text-white block mb-1">اسم الخدمة (عربي)</label>
                <input value={config.name} onChange={e => setConfig({ ...config, name: e.target.value })}
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none text-white"
                  style={{ background: "oklch(0.18 0.03 255)", border: "1px solid oklch(0.22 0.04 255)" }}
                  placeholder="مثال: إدارة العقارات" />
              </div>
              <div>
                <label className="text-sm font-medium text-white block mb-1">اسم الخدمة (إنجليزي)</label>
                <input value={config.nameEn} onChange={e => setConfig({ ...config, nameEn: e.target.value })}
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none text-white" dir="ltr"
                  style={{ background: "oklch(0.18 0.03 255)", border: "1px solid oklch(0.22 0.04 255)" }}
                  placeholder="e.g. Real Estate Management" />
              </div>
              <div>
                <label className="text-sm font-medium text-white block mb-1">الوصف</label>
                <textarea value={config.description} onChange={e => setConfig({ ...config, description: e.target.value })}
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none text-white resize-none h-20"
                  style={{ background: "oklch(0.18 0.03 255)", border: "1px solid oklch(0.22 0.04 255)" }}
                  placeholder="وصف مختصر للخدمة..." />
              </div>
              <div>
                <label className="text-sm font-medium text-white block mb-2">اللون</label>
                <div className="grid grid-cols-4 gap-2">
                  {COLORS.map(c => (
                    <button key={c.value} onClick={() => setConfig({ ...config, color: c.value })}
                      className={`p-2 rounded-xl text-center transition-all ${config.color === c.value ? "ring-2 ring-white" : ""}`}
                      style={{ background: "oklch(0.13 0.03 255)", border: `1px solid ${config.color === c.value ? "oklch(0.55 0.20 264)" : "oklch(0.22 0.04 255)"}` }}>
                      <div className={`w-6 h-6 rounded-lg bg-gradient-to-br ${c.class} mx-auto mb-1`} />
                      <span className="text-xs text-white">{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Features */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-white">مميزات الخدمة</h3>
            <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>اختر المكونات التي ستُولّد تلقائياً</p>
            <div className="grid grid-cols-2 gap-2">
              {FEATURE_OPTIONS.map(f => (
                <button key={f.id} onClick={() => toggleFeature(f.id)}
                  className="rounded-xl p-3 text-right transition-all flex items-center gap-3"
                  style={{
                    background: config.features.includes(f.id) ? "oklch(0.42 0.22 264 / 0.2)" : "oklch(0.13 0.03 255)",
                    border: `1px solid ${config.features.includes(f.id) ? "oklch(0.55 0.20 264)" : "oklch(0.22 0.04 255)"}`,
                  }}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ background: config.features.includes(f.id) ? "oklch(0.42 0.22 264 / 0.3)" : "oklch(0.18 0.03 255)" }}>
                    <f.icon size={14} style={{ color: config.features.includes(f.id) ? "oklch(0.55 0.20 264)" : "oklch(0.50 0.01 240)" }} />
                  </div>
                  <span className="text-sm" style={{ color: config.features.includes(f.id) ? "white" : "oklch(0.60 0.01 240)" }}>
                    {f.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 3: Generate */}
        {step === 3 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-white">مراجعة وتوليد</h3>
            <div className="rounded-2xl border p-4 space-y-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
              <div className="flex justify-between text-sm">
                <span style={{ color: "oklch(0.60 0.01 240)" }}>الاسم:</span>
                <span className="text-white font-medium">{config.name || "—"}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span style={{ color: "oklch(0.60 0.01 240)" }}>الاسم الإنجليزي:</span>
                <span className="text-white font-medium">{config.nameEn || "—"}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span style={{ color: "oklch(0.60 0.01 240)" }}>المميزات:</span>
                <span className="text-white font-medium">{config.features.length} مكون</span>
              </div>
              <div className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
                سيتم توليد: {config.features.map(f => FEATURE_OPTIONS.find(o => o.id === f)?.label).join("، ")}
              </div>
            </div>

            {!generated ? (
              <button onClick={handleGenerate}
                className="w-full py-3 rounded-xl text-sm font-bold text-white transition-all active:scale-[0.98]"
                style={{ background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" }}
                disabled={!config.name}>
                <Zap size={14} className="inline ml-1" />توليد هيكل الخدمة
              </button>
            ) : (
              <div className="rounded-2xl border p-4" style={{ background: "oklch(0.55 0.18 145 / 0.1)", borderColor: "oklch(0.55 0.18 145 / 0.3)" }}>
                <div className="flex items-center gap-2 mb-2">
                  <Check size={16} style={{ color: "oklch(0.55 0.18 145)" }} />
                  <span className="text-sm font-semibold" style={{ color: "oklch(0.55 0.18 145)" }}>تم توليد الهيكل بنجاح</span>
                </div>
                <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
                  تم إنشاء: Router, Schema, Page, Navigation, RBAC, Events, Tests
                </p>
                <button onClick={() => navigate("/hub")} className="mt-3 px-4 py-2 rounded-xl text-xs font-medium text-white"
                  style={{ background: "oklch(0.42 0.22 264)" }}>
                  الذهاب للقطاعات
                </button>
              </div>
            )}
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex justify-between mt-8">
          <button onClick={() => setStep(Math.max(1, step - 1))} disabled={step === 1}
            className="px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-30 transition-colors"
            style={{ color: "oklch(0.60 0.01 240)" }}>
            <ChevronRight size={14} className="inline ml-1" />السابق
          </button>
          {step < totalSteps && (
            <button onClick={() => setStep(step + 1)}
              className="px-4 py-2 rounded-xl text-sm font-bold text-white"
              style={{ background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" }}
              disabled={step === 1 && !config.name}>
              التالي<ChevronLeft size={14} className="inline mr-1" />
            </button>
          )}
        </div>
      </div>
    </HRBSectorShell>
  );
}
