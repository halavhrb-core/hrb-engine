/**
 * HRB Platform Owner Portal — بوابة مالك المنصة
 * - RBAC: admin فقط (يعتمد على useAuth().user?.role)
 * - يعرض حالة حقيقية لكل خدمة من healthCheck
 * - Platform Agent تشخيصي: يقرأ TASK_LEDGER وحالة الخدمات
 * - لا أرقام ثابتة — كل شيء من API
 */
import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  Shield, Database, Brain, Mic, Key, Server,
  RefreshCw, AlertTriangle, CheckCircle2, XCircle,
  Clock, Activity, Send, Loader2
} from "lucide-react";
import { toast } from "sonner";

type ServiceStatus = { status: string; latency_ms?: number; detail?: string };

const STATUS_ICON: Record<string, { icon: typeof CheckCircle2; color: string; label: string }> = {
  ACTIVE: { icon: CheckCircle2, color: "text-green-500", label: "نشط" },
  DEGRADED: { icon: AlertTriangle, color: "text-yellow-500", label: "متدهور" },
  NOT_CONFIGURED: { icon: XCircle, color: "text-gray-400", label: "غير مهيأ" },
  BLOCKED_CONNECTOR: { icon: XCircle, color: "text-red-500", label: "محجوب" },
  AUTH_FAILED: { icon: XCircle, color: "text-red-500", label: "فشل المصادقة" },
  RATE_LIMITED: { icon: Clock, color: "text-orange-500", label: "محدود" },
  DISABLED: { icon: XCircle, color: "text-gray-500", label: "معطل" },
  TESTING: { icon: Loader2, color: "text-blue-500 animate-spin", label: "جاري الاختبار" },
};

function ServiceCard({ name, nameAr, data, icon: Icon }: { name: string; nameAr: string; data?: ServiceStatus; icon: typeof Database }) {
  const s = data ? (STATUS_ICON[data.status] ?? STATUS_ICON.DEGRADED) : { icon: Clock, color: "text-gray-300", label: "لم يُفحص" };
  const StatusIcon = s.icon;
  return (
    <Card className="bg-[oklch(0.12_0.02_255)] border-[oklch(0.2_0.03_255)]">
      <CardContent className="p-4 flex items-center gap-3">
        <Icon className="w-8 h-8 text-[oklch(0.7_0.12_85)]" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-white text-sm">{nameAr}</p>
          <p className="text-xs text-gray-400">{name}</p>
        </div>
        <div className="text-left flex flex-col items-end gap-1">
          <StatusIcon className={`w-5 h-5 ${s.color}`} />
          <span className={`text-xs ${s.color}`}>{s.label}</span>
          {data?.latency_ms != null && <span className="text-[10px] text-gray-500">{data.latency_ms}ms</span>}
        </div>
      </CardContent>
      {data?.detail && <p className="px-4 pb-3 text-[10px] text-gray-500 truncate" dir="ltr">{data.detail}</p>}
    </Card>
  );
}

export default function PlatformOwner() {
  const { user, loading: authLoading } = useAuth();
  const [agentInput, setAgentInput] = useState("");
  const [agentLog, setAgentLog] = useState<string[]>([]);

  const healthMut = trpc.platformMonitor.healthCheck.useMutation({
    onSuccess: () => toast.success("تم فحص الخدمات"),
    onError: (e) => toast.error(e.message),
  });
  const statusQ = trpc.platformMonitor.status.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });

  // RBAC: admin فقط
  if (authLoading) return <div className="flex items-center justify-center h-screen bg-[oklch(0.09_0.025_255)]"><Loader2 className="w-8 h-8 animate-spin text-[oklch(0.7_0.12_85)]" /></div>;
  if (!user || user.role !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[oklch(0.09_0.025_255)] text-white gap-4">
        <Shield className="w-16 h-16 text-red-500" />
        <h1 className="text-2xl font-bold">ممنوع الوصول</h1>
        <p className="text-gray-400">هذه الصفحة مخصصة لمالك المنصة فقط (صلاحية admin)</p>
      </div>
    );
  }

  const health = healthMut.data as Record<string, ServiceStatus> | undefined;
  const readiness = statusQ.data;
  const progress = readiness?.overall_progress_percent ?? 0;

  // Platform Agent — تشخيصي فقط
  const runAgent = () => {
    if (!agentInput.trim()) return;
    const q = agentInput.trim();
    setAgentInput("");
    setAgentLog(prev => [...prev, `[طلب] ${q}`]);

    // تشخيص محلي بناءً على البيانات المتاحة
    const lines: string[] = [];
    if (health) {
      const down = Object.entries(health).filter(([, v]) => v.status !== "ACTIVE" && v.status !== "NOT_CONFIGURED");
      if (down.length > 0) {
        lines.push(`⚠ خدمات متدهورة: ${down.map(([k, v]) => `${k}(${v.status})`).join(", ")}`);
        lines.push(`→ إجراء مقترح: فحص الاتصال وإعادة تهيئة المفاتيح`);
      } else {
        lines.push("✓ جميع الخدمات المهيأة تعمل بشكل طبيعي");
      }
    } else {
      lines.push("⚠ لم يتم فحص الخدمات بعد — اضغط 'فحص الخدمات' أولاً");
    }
    if (readiness) {
      lines.push(`📊 نسبة الجاهزية: ${progress}% — ${readiness.active?.length ?? 0} مهام نشطة، ${readiness.blocked?.length ?? 0} محجوبة`);
    }
    lines.push(`📌 SHA الحالي: ${readiness?.generated_at ?? "غير متاح"}`);
    lines.push(`🔍 correlation_id: ${crypto.randomUUID().substring(0, 8).toUpperCase()}`);

    setAgentLog(prev => [...prev, ...lines.map(l => `[وكيل] ${l}`)]);
  };

  return (
    <div className="min-h-screen bg-[oklch(0.09_0.025_255)] text-white" dir="rtl">
      {/* Header */}
      <div className="border-b border-[oklch(0.2_0.03_255)] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Shield className="w-7 h-7 text-[oklch(0.7_0.12_85)]" />
          <div>
            <h1 className="text-xl font-bold">بوابة مالك المنصة</h1>
            <p className="text-xs text-gray-400">HRB Platform Owner Portal — {user.name ?? user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="border-[oklch(0.7_0.12_85)] text-[oklch(0.7_0.12_85)]">
            admin
          </Badge>
          <Button
            size="sm"
            onClick={() => healthMut.mutate()}
            disabled={healthMut.isPending}
            className="bg-[oklch(0.35_0.15_255)] hover:bg-[oklch(0.4_0.15_255)]"
          >
            {healthMut.isPending ? <Loader2 className="w-4 h-4 animate-spin ml-1" /> : <RefreshCw className="w-4 h-4 ml-1" />}
            فحص الخدمات
          </Button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {/* نسبة الجاهزية */}
        <Card className="bg-[oklch(0.12_0.02_255)] border-[oklch(0.2_0.03_255)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Activity className="w-5 h-5 text-[oklch(0.7_0.12_85)]" />
              نسبة الجاهزية
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className="flex-1 bg-[oklch(0.15_0.02_255)] rounded-full h-4 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${progress}%`,
                    background: progress >= 80 ? "oklch(0.6 0.2 145)" : progress >= 50 ? "oklch(0.7 0.12 85)" : "oklch(0.6 0.2 25)",
                  }}
                />
              </div>
              <span className="text-2xl font-bold text-[oklch(0.7_0.12_85)]">{progress}%</span>
            </div>
            {readiness && (
              <div className="mt-3 flex gap-4 text-sm text-gray-400">
                <span>مهام نشطة: {readiness.active?.length ?? 0}</span>
                <span>محجوبة: {readiness.blocked?.length ?? 0}</span>
                <span>مكتملة: {readiness.tasks?.filter((t: any) => t.progress_percent >= 100).length ?? 0}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* حالة الخدمات */}
        <div>
          <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
            <Server className="w-5 h-5" /> حالة الخدمات
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <ServiceCard name="PostgreSQL" nameAr="قاعدة البيانات" data={health?.database} icon={Database} />
            <ServiceCard name="OpenAI" nameAr="الذكاء الاصطناعي (OpenAI)" data={health?.openai} icon={Brain} />
            <ServiceCard name="DeepSeek" nameAr="الذكاء الاصطناعي (DeepSeek)" data={health?.deepseek} icon={Brain} />
            <ServiceCard name="Manus Forge" nameAr="Manus Forge (تطوير فقط)" data={health?.manus_forge} icon={Brain} />
            <ServiceCard name="Voice/Whisper" nameAr="التسجيل الصوتي" data={health?.voice} icon={Mic} />
            <ServiceCard name="API Keys" nameAr="مفاتيح API" data={health?.api_keys} icon={Key} />
          </div>
        </div>

        <Separator className="bg-[oklch(0.2_0.03_255)]" />

        {/* Platform Agent */}
        <Card className="bg-[oklch(0.12_0.02_255)] border-[oklch(0.2_0.03_255)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Brain className="w-5 h-5 text-[oklch(0.7_0.12_85)]" />
              وكيل المنصة التشخيصي
            </CardTitle>
            <p className="text-xs text-gray-400">يقرأ حالة الخدمات والمهام ويقترح الإجراء التالي — لا ينفذ إجراءات حساسة بدون موافقة</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="bg-[oklch(0.08_0.02_255)] rounded-lg p-3 h-48 overflow-y-auto text-sm font-mono space-y-1" dir="rtl">
              {agentLog.length === 0 ? (
                <p className="text-gray-500">اكتب سؤالاً أو اضغط 'فحص الخدمات' أولاً...</p>
              ) : (
                agentLog.map((line, i) => (
                  <p key={i} className={line.startsWith("[وكيل]") ? "text-[oklch(0.7_0.12_85)]" : "text-gray-300"}>{line}</p>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <Textarea
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                placeholder="ما حالة قاعدة البيانات؟ ما المهام المحجوبة؟..."
                className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)] text-white resize-none h-10 min-h-[40px]"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); runAgent(); } }}
              />
              <Button onClick={runAgent} size="sm" className="bg-[oklch(0.35_0.15_255)]">
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
