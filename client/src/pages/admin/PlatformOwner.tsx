import { useState } from "react";
import { Activity, Brain, CheckCircle2, Clock, Database, HardDrive, Key, Loader2, Mic, RefreshCw, Send, Shield, TriangleAlert, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

type ServiceStatus = { status: string; latency_ms?: number; detail?: string };

const STATUS_STYLE: Record<string, { icon: typeof CheckCircle2; className: string; label: string }> = {
  ACTIVE: { icon: CheckCircle2, className: "text-green-500", label: "نشط" },
  DEGRADED: { icon: TriangleAlert, className: "text-yellow-500", label: "متدهور" },
  NOT_CONFIGURED: { icon: XCircle, className: "text-gray-400", label: "غير مهيأ" },
  BLOCKED_CONNECTOR: { icon: XCircle, className: "text-red-500", label: "محجوب" },
  AUTH_FAILED: { icon: XCircle, className: "text-red-500", label: "فشل المصادقة" },
  DISABLED: { icon: XCircle, className: "text-gray-500", label: "مغلق" },
  CLOSED: { icon: Shield, className: "text-amber-500", label: "بوابة مغلقة" },
  CONFIGURED_NOT_E2E_VERIFIED: { icon: Clock, className: "text-blue-400", label: "مهيأ وغير مختبر E2E" },
};

function ServiceCard({ name, nameAr, data, icon: Icon }: { name: string; nameAr: string; data?: ServiceStatus; icon: typeof Database }) {
  const style = data ? (STATUS_STYLE[data.status] ?? STATUS_STYLE.DEGRADED) : { icon: Clock, className: "text-gray-300", label: "لم يُفحص" };
  const StatusIcon = style.icon;
  return (
    <Card className="border-[oklch(0.2_0.03_255)] bg-[oklch(0.12_0.02_255)]">
      <CardContent className="flex items-center gap-3 p-4">
        <Icon className="h-8 w-8 text-[oklch(0.7_0.12_85)]" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">{nameAr}</p>
          <p className="text-xs text-gray-400">{name}</p>
          {data?.detail && <p className="mt-1 truncate text-[10px] text-gray-500">{data.detail}</p>}
        </div>
        <div className="flex flex-col items-end gap-1 text-left">
          <StatusIcon className={`h-5 w-5 ${style.className}`} />
          <span className={`text-xs ${style.className}`}>{style.label}</span>
          {data?.latency_ms != null && <span className="text-[10px] text-gray-500">{data.latency_ms}ms</span>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function PlatformOwner() {
  const { user, loading } = useAuth();
  const [question, setQuestion] = useState("");
  const [agentLog, setAgentLog] = useState<string[]>([]);

  const statusQuery = trpc.platformMonitor.status.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const healthMutation = trpc.platformMonitor.healthCheck.useMutation({
    onSuccess: () => toast.success("اكتمل فحص الخدمات"),
    onError: error => toast.error(error.message),
  });
  const askMutation = trpc.platformMonitor.ask.useMutation({
    onSuccess(data) {
      setAgentLog(previous => [
        ...previous,
        `[وكيل] ${data.summary}`,
        ...data.findings.slice(0, 8).map(finding => `[وكيل] ${finding.task_id}: ${finding.status} — ${finding.objective}`),
      ]);
    },
    onError: error => setAgentLog(previous => [...previous, `[وكيل] تعذر الاستعلام: ${error.message}`]),
  });

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[oklch(0.09_0.025_255)]"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }
  if (!user || user.role !== "admin") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[oklch(0.09_0.025_255)] text-white" dir="rtl">
        <Shield className="h-16 w-16 text-red-500" />
        <h1 className="text-2xl font-bold">ممنوع الوصول</h1>
        <p className="text-gray-400">هذه البوابة مخصصة لمالك منصة HRB فقط.</p>
      </div>
    );
  }

  const services = healthMutation.data?.services as Record<string, ServiceStatus> | undefined;
  const readiness = statusQuery.data;
  const progress = readiness?.overall_progress_percent ?? 0;

  const askAgent = () => {
    const value = question.trim();
    if (!value || askMutation.isPending) return;
    setQuestion("");
    setAgentLog(previous => [...previous, `[مالك] ${value}`]);
    askMutation.mutate({ question: value });
  };

  return (
    <main className="min-h-screen bg-[oklch(0.09_0.025_255)] text-white" dir="rtl">
      <header className="flex items-center justify-between border-b border-[oklch(0.2_0.03_255)] px-6 py-4">
        <div className="flex items-center gap-3">
          <Shield className="h-7 w-7 text-[oklch(0.7_0.12_85)]" />
          <div>
            <h1 className="text-xl font-bold">بوابة مالك HRB</h1>
            <p className="text-xs text-gray-400">منفصلة عن حسابات المؤسسات والعملاء</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline">Platform Admin</Badge>
          <Button size="sm" onClick={() => healthMutation.mutate()} disabled={healthMutation.isPending}>
            {healthMutation.isPending ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : <RefreshCw className="ml-1 h-4 w-4" />}
            فحص الخدمات
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 p-6">
        <Card className="border-[oklch(0.2_0.03_255)] bg-[oklch(0.12_0.02_255)]">
          <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5" />حالة سجل التنفيذ</CardTitle></CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className="h-4 flex-1 overflow-hidden rounded-full bg-[oklch(0.15_0.02_255)]">
                <div className="h-full rounded-full bg-[oklch(0.55_0.16_145)]" style={{ width: `${progress}%` }} />
              </div>
              <span className="text-2xl font-bold">{progress}%</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-400">
              <span>نشطة: {readiness?.active.length ?? 0}</span>
              <span>محجوبة: {readiness?.blocked.length ?? 0}</span>
              <span>آخر توليد: {readiness?.generated_at ?? "غير متاح"}</span>
            </div>
          </CardContent>
        </Card>

        <section>
          <h2 className="mb-3 text-lg font-semibold">الخدمات والبوابات</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ServiceCard name="PostgreSQL" nameAr="قاعدة البيانات" data={services?.database} icon={Database} />
            <ServiceCard name="OpenAI" nameAr="OpenAI" data={services?.openai} icon={Brain} />
            <ServiceCard name="DeepSeek" nameAr="DeepSeek" data={services?.deepseek} icon={Brain} />
            <ServiceCard name="HRB Storage" nameAr="تخزين HRB المشفر" data={services?.storage} icon={HardDrive} />
            <ServiceCard name="Voice" nameAr="الصوت والتحويل النصي" data={services?.voice} icon={Mic} />
            <ServiceCard name="Real Data Gate" nameAr="بوابة البيانات الحقيقية" data={services?.real_data_gate} icon={Key} />
          </div>
        </section>

        <Card className="border-[oklch(0.2_0.03_255)] bg-[oklch(0.12_0.02_255)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Brain className="h-5 w-5" />وكيل المنصة التشخيصي</CardTitle>
            <p className="text-xs text-gray-400">يقرأ سجل الأدلة فقط ولا ينفذ إجراء حساس أو يدعي فحصاً لم يحدث.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-56 space-y-1 overflow-y-auto rounded-lg bg-[oklch(0.08_0.02_255)] p-3 font-mono text-sm">
              {agentLog.length === 0 ? <p className="text-gray-500">اسأل عن مهمة أو عائق مسجل...</p> : agentLog.map((line, index) => <p key={index}>{line}</p>)}
            </div>
            <div className="flex gap-2">
              <Textarea
                value={question}
                onChange={event => setQuestion(event.target.value)}
                placeholder="ما حالة عزل المستأجرين؟"
                className="h-10 min-h-[40px] resize-none bg-[oklch(0.1_0.02_255)]"
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    askAgent();
                  }
                }}
              />
              <Button onClick={askAgent} disabled={askMutation.isPending}><Send className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
