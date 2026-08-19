import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  FileCheck,
  Package,
  RefreshCw,
  Shield,
  XCircle,
} from "lucide-react";

function StatusIcon({ status }: { status: string }) {
  if (status === "ok") return <CheckCircle2 className="h-5 w-5 text-emerald-500" />;
  if (status === "stop") return <XCircle className="h-5 w-5 text-red-500" />;
  return <AlertCircle className="h-5 w-5 text-amber-500" />;
}

function StatusBadge({ status }: { status: string }) {
  if (status === "ok") return <Badge className="border-emerald-200 bg-emerald-100 text-emerald-700">مثبت</Badge>;
  if (status === "stop") return <Badge className="border-red-200 bg-red-100 text-red-700">مانع</Badge>;
  return <Badge className="border-amber-200 bg-amber-100 text-amber-700">غير مكتمل</Badge>;
}

const gateIcons = [Shield, Database, FileCheck, Clock, Package] as const;

export default function AuditReadiness() {
  const query = trpc.auditReadiness.getGates.useQuery(undefined, {
    refetchInterval: 30_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  if (query.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950" dir="rtl">
        <div className="text-center">
          <div className="mx-auto mb-4 h-14 w-14 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
          <p className="text-slate-400">جاري فحص أدلة الجاهزية...</p>
        </div>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6" dir="rtl">
        <Card className="w-full max-w-xl border-red-800/50 bg-red-950/30 text-white">
          <CardContent className="p-6 text-center">
            <XCircle className="mx-auto mb-3 h-10 w-10 text-red-400" />
            <h1 className="text-lg font-bold">تعذر قياس جاهزية التدقيق</h1>
            <p className="mt-2 text-sm text-slate-400">لن تُعرض نسبة افتراضية عند فشل قاعدة البيانات أو الصلاحيات.</p>
            <Button onClick={() => query.refetch()} className="mt-4">إعادة المحاولة</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { gates, readinessPct, blockers, gatesOk, totalGates, exportImplemented } = query.data;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 p-4 text-white sm:p-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">جاهزية المراجعة الخارجية</h1>
            <p className="mt-1 text-sm text-slate-400">كل نسبة هنا مبنية على دليل محفوظ؛ غياب الدليل يبقى «غير مكتمل» ولا يتحول إلى نجاح.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
              className="border-slate-700 text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className={`ml-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </Button>
            <Badge className={exportImplemented ? "bg-emerald-700" : "bg-slate-700 text-slate-200"}>
              {exportImplemented ? "التصدير موصول" : "التصدير غير موصول"}
            </Badge>
          </div>
        </header>

        <Card className="mb-8 border-slate-800 bg-slate-900">
          <CardContent className="p-6">
            <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-slate-400">نسبة الجاهزية المثبتة</p>
                <p className="mt-1 text-5xl font-bold text-white">{readinessPct}%</p>
                <p className="mt-1 text-sm text-slate-400">{gatesOk} من {totalGates} بوابات مثبتة</p>
              </div>
              <div className="text-right text-xs leading-6 text-slate-400">
                <p>كل بوابة = 20%</p>
                <p>النجاح لا يعتمد على بيانات افتراضية.</p>
                <p>التحديث التلقائي كل 30 ثانية.</p>
              </div>
            </div>
            <Progress value={readinessPct} className="h-2 bg-slate-800" />
          </CardContent>
        </Card>

        <div className="mb-8 grid grid-cols-1 gap-5">
          {gates.map((gate, index) => {
            const Icon = gateIcons[index] ?? Shield;
            const tone = gate.status === "ok"
              ? "border-emerald-800/50 bg-emerald-950/30"
              : gate.status === "stop"
                ? "border-red-800/50 bg-red-950/30"
                : "border-amber-800/50 bg-amber-950/30";
            return (
              <Card key={gate.id} className={`border ${tone}`}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="rounded-lg bg-slate-900/60 p-2"><Icon className="h-5 w-5 text-slate-200" /></div>
                      <div>
                        <CardTitle className="text-base text-white">البوابة {gate.id}: {gate.name}</CardTitle>
                        <p className="mt-0.5 text-sm font-semibold text-slate-300">{gate.metric}</p>
                      </div>
                    </div>
                    <StatusBadge status={gate.status} />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1">
                    {gate.checks.map((check, checkIndex) => (
                      <div key={`${gate.id}-${checkIndex}`} className="flex flex-col gap-1 border-b border-slate-800/50 py-2 last:border-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2">
                          <StatusIcon status={check.status} />
                          <span className="text-sm text-slate-300">{check.label}</span>
                        </div>
                        <span className="font-mono text-sm font-semibold text-slate-300">{check.count}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {blockers.length > 0 ? (
          <Card className="border-red-800/50 bg-red-950/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-400">
                <XCircle className="h-5 w-5" />
                الموانع المرتبة حسب البوابة
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {blockers.map(blocker => (
                <div key={blocker.rank} className="flex flex-col gap-2 rounded-lg border border-red-800/30 bg-red-950/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-800 text-xs font-bold text-white">{blocker.rank}</span>
                    <div>
                      <p className="text-sm font-medium text-white">{blocker.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{blocker.meta}</p>
                    </div>
                  </div>
                  <Badge className="w-fit border-red-700 bg-red-900 text-red-300">{blocker.gain} عند الإغلاق</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : (
          <Card className="border-emerald-700 bg-emerald-950/30">
            <CardContent className="p-6 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-400" />
              <h3 className="font-bold text-emerald-300">جميع البوابات المثبتة مكتملة</h3>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
