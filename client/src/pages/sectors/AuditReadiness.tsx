import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, XCircle, AlertCircle, Download, RefreshCw, Shield, FileCheck, Clock, Database, Package } from "lucide-react";

const statusIcon = (s: string) => {
  if (s === "ok") return <CheckCircle2 className="w-5 h-5 text-emerald-500" />;
  if (s === "stop") return <XCircle className="w-5 h-5 text-red-500" />;
  return <AlertCircle className="w-5 h-5 text-amber-500" />;
};

const statusBadge = (s: string) => {
  if (s === "ok") return <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">مكتمل</Badge>;
  if (s === "stop") return <Badge className="bg-red-100 text-red-700 border-red-200">موقوف</Badge>;
  return <Badge className="bg-amber-100 text-amber-700 border-amber-200">انتظار</Badge>;
};

const gateIcons = [Shield, Database, FileCheck, Clock, Package];

export default function AuditReadiness() {
  const { data, isLoading, refetch } = trpc.auditReadiness.getGates.useQuery(undefined, { refetchInterval: 30000 });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-950">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-400">جاري تحليل جاهزية المراجعة...</p>
        </div>
      </div>
    );
  }

  const gates = data?.gates ?? [];
  const readinessPct = data?.readinessPct ?? 0;
  const blockers = data?.blockers ?? [];

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-white p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white">جاهزية المراجعة الخارجية</h1>
          <p className="text-slate-400 mt-1">تحقق لحظي من البوابات الخمس — بيانات حقيقية من قاعدة البيانات</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" size="sm" onClick={() => refetch()} className="border-slate-700 text-slate-300 hover:bg-slate-800">
            <RefreshCw className="w-4 h-4 ml-2" />
            تحديث
          </Button>
          {readinessPct === 100 && (
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700">
              <Download className="w-4 h-4 ml-2" />
              تصدير حزمة المراجعة
            </Button>
          )}
        </div>
      </div>

      {/* نسبة الجاهزية الكلية */}
      <Card className="bg-slate-900 border-slate-800 mb-8">
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-slate-400 text-sm">نسبة الجاهزية الكلية</p>
              <p className="text-5xl font-bold text-white mt-1">{readinessPct}%</p>
              <p className="text-slate-400 text-sm mt-1">{data?.gatesOk ?? 0} من {data?.totalGates ?? 5} بوابات مكتملة</p>
            </div>
            <div className="w-32 h-32 relative">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle cx="60" cy="60" r="50" fill="none" stroke="#1e293b" strokeWidth="12" />
                <circle
                  cx="60" cy="60" r="50" fill="none"
                  stroke={readinessPct === 100 ? "#10b981" : readinessPct >= 60 ? "#f59e0b" : "#ef4444"}
                  strokeWidth="12"
                  strokeDasharray={`${(readinessPct / 100) * 314} 314`}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-xl font-bold">{readinessPct}%</span>
              </div>
            </div>
          </div>
          <Progress value={readinessPct} className="h-2 bg-slate-800" />
        </CardContent>
      </Card>

      {/* البوابات الخمس */}
      <div className="grid grid-cols-1 gap-6 mb-8">
        {gates.map((gate: any, idx: number) => {
          const Icon = gateIcons[idx] ?? Shield;
          return (
            <Card key={gate.id} className={`border ${gate.status === 'ok' ? 'bg-emerald-950/30 border-emerald-800/50' : gate.status === 'stop' ? 'bg-red-950/30 border-red-800/50' : 'bg-amber-950/30 border-amber-800/50'}`}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${gate.status === 'ok' ? 'bg-emerald-900/50' : gate.status === 'stop' ? 'bg-red-900/50' : 'bg-amber-900/50'}`}>
                      <Icon className={`w-5 h-5 ${gate.status === 'ok' ? 'text-emerald-400' : gate.status === 'stop' ? 'text-red-400' : 'text-amber-400'}`} />
                    </div>
                    <div>
                      <CardTitle className="text-white text-base">البوابة {gate.id}: {gate.name}</CardTitle>
                      <p className={`text-sm font-semibold mt-0.5 ${gate.status === 'ok' ? 'text-emerald-400' : gate.status === 'stop' ? 'text-red-400' : 'text-amber-400'}`}>
                        {gate.metric}
                      </p>
                    </div>
                  </div>
                  {statusBadge(gate.status)}
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {gate.checks?.map((check: any, ci: number) => (
                    <div key={ci} className="flex items-center justify-between py-2 border-b border-slate-800/50 last:border-0">
                      <div className="flex items-center gap-2">
                        {statusIcon(check.status)}
                        <span className="text-slate-300 text-sm">{check.label}</span>
                      </div>
                      <span className={`text-sm font-mono font-semibold ${check.status === 'ok' ? 'text-emerald-400' : check.status === 'stop' ? 'text-red-400' : 'text-amber-400'}`}>
                        {check.count}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* الموانع */}
      {blockers.length > 0 && (
        <Card className="bg-red-950/20 border-red-800/50 mb-8">
          <CardHeader>
            <CardTitle className="text-red-400 flex items-center gap-2">
              <XCircle className="w-5 h-5" />
              الموانع المطلوب حلها قبل المراجعة
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {blockers.map((b: any, i: number) => (
                <div key={i} className="flex items-center justify-between p-3 bg-red-950/30 rounded-lg border border-red-800/30">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-full bg-red-800 text-white text-xs font-bold flex items-center justify-center">{b.rank}</span>
                    <div>
                      <p className="text-white font-medium text-sm">{b.title}</p>
                      <p className="text-slate-400 text-xs">{b.meta}</p>
                    </div>
                  </div>
                  <Badge className="bg-red-900 text-red-300 border-red-700">{b.gain} جاهزية</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {readinessPct === 100 && (
        <Card className="bg-emerald-950/30 border-emerald-700">
          <CardContent className="p-6 text-center">
            <CheckCircle2 className="w-16 h-16 text-emerald-400 mx-auto mb-4" />
            <h3 className="text-xl font-bold text-emerald-300 mb-2">جاهز للمراجعة الخارجية</h3>
            <p className="text-slate-400 mb-4">جميع البوابات الخمس مكتملة — يمكن تصدير حزمة المراجعة الآن</p>
            <Button className="bg-emerald-600 hover:bg-emerald-700">
              <Download className="w-4 h-4 ml-2" />
              تصدير حزمة المراجعة الكاملة
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
