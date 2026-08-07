/**
 * TASK 8: Owner Agent & Source Manager
 * Owner-only page inside HRB portal
 * Manages: agents, sources, versions, gates, approvals, rejections, revocations
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Shield, FileText, CheckCircle2, XCircle, AlertTriangle, Clock, Upload, Eye, RotateCcw, Ban } from "lucide-react";

const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-yellow-600", QUARANTINED: "bg-orange-600", REJECTED: "bg-red-600",
  VERIFIED: "bg-green-600", EXPIRED: "bg-gray-600", REVOKED: "bg-red-800",
  SUPERSEDED: "bg-blue-600", REVIEW_REQUIRED: "bg-purple-600",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "قيد المراجعة", QUARANTINED: "معزول", REJECTED: "مرفوض",
  VERIFIED: "معتمد", EXPIRED: "منتهي", REVOKED: "مسحوب",
  SUPERSEDED: "مستبدل", REVIEW_REQUIRED: "يحتاج مراجعة",
};

const GATE_ICONS: Record<string, typeof Shield> = {
  G1_INGESTION: Upload, G2_FRESHNESS: Clock, G3_AUTHORITY: Shield,
  G4_CONSISTENCY: Eye, G5_PURPOSE_FIT: FileText,
};

export default function SourceManager() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("agents");
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [newSource, setNewSource] = useState({ sourceId: "", classification: "OWNER_APPROVED_SOURCE", purpose: "", tags: "", content: "" });
  const [rejectReason, setRejectReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");

  // Queries
  const sourcesQ = trpc.sourceStore.list.useQuery({ limit: 50 });
  const detailQ = trpc.sourceStore.getDetail.useQuery({ sourceId: selectedSource ?? "" }, { enabled: !!selectedSource });

  // Mutations
  const registerMut = trpc.sourceStore.register.useMutation({ onSuccess: () => { sourcesQ.refetch(); toast.success("تم تسجيل المصدر"); } });
  const verifyMut = trpc.sourceStore.verify.useMutation({ onSuccess: () => { sourcesQ.refetch(); detailQ.refetch(); toast.success("تم اعتماد المصدر"); } });
  const rejectMut = trpc.sourceStore.reject.useMutation({ onSuccess: () => { sourcesQ.refetch(); detailQ.refetch(); toast.success("تم رفض المصدر"); } });
  const revokeMut = trpc.sourceStore.revoke.useMutation({ onSuccess: () => { sourcesQ.refetch(); detailQ.refetch(); toast.success("تم سحب المصدر"); } });

  if (user?.role !== "admin") {
    return (
      <div className="flex items-center justify-center h-full" dir="rtl">
        <Card className="bg-red-950/50 border-red-800 max-w-md">
          <CardContent className="p-8 text-center">
            <Ban className="w-12 h-12 mx-auto mb-4 text-red-500" />
            <h2 className="text-xl font-bold text-red-400 mb-2">وصول مرفوض</h2>
            <p className="text-gray-400">هذه الصفحة متاحة لمالك المنصة فقط.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center gap-3 mb-6">
        <Shield className="w-8 h-8 text-[oklch(0.7_0.12_85)]" />
        <div>
          <h1 className="text-2xl font-bold text-white">إدارة الوكلاء والمصادر</h1>
          <p className="text-sm text-gray-400">HRB_SOURCE_BOUND_V1 — مصادر معتمدة فقط</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-[oklch(0.12_0.02_255)]">
          <TabsTrigger value="agents">الوكلاء</TabsTrigger>
          <TabsTrigger value="sources">المصادر</TabsTrigger>
          <TabsTrigger value="register">تسجيل مصدر</TabsTrigger>
          {selectedSource && <TabsTrigger value="detail">تفاصيل المصدر</TabsTrigger>}
        </TabsList>

        {/* Agents Tab */}
        <TabsContent value="agents" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { id: "platform-maintenance", name: "صيانة المنصة", domain: "platform_operations", enabled: true },
              { id: "accounting", name: "المحاسبة والربط المالي", domain: "accounting", enabled: true },
              { id: "saudi-compliance", name: "الأنظمة والامتثال السعودي", domain: "saudi_compliance", enabled: true },
              { id: "logistics", name: "الخدمات اللوجستية والأسطول", domain: "logistics", enabled: true },
              { id: "spare-parts", name: "قطع الغيار والمخزون", domain: "spare_parts_inventory", enabled: true },
              { id: "integrations", name: "الترابط والتكاملات", domain: "integrations", enabled: true },
              { id: "market-research", name: "أبحاث السوق والأسعار", domain: "market_research", enabled: true },
              { id: "customer-onboarding", name: "تسجيل العملاء والاشتراكات", domain: "customer_onboarding", enabled: true },
            ].map(agent => (
              <Card key={agent.id} className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm text-white">{agent.name}</CardTitle>
                    <Badge className={agent.enabled ? "bg-green-700" : "bg-gray-700"}>{agent.enabled ? "نشط" : "معطّل"}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-xs text-gray-400">النطاق: {agent.domain}</p>
                  <p className="text-xs text-gray-400">المعرّف: {agent.id}</p>
                  <p className="text-xs text-gray-400">الوضع: SOURCE_ONLY | external_web: DENY</p>
                  <div className="flex gap-1 mt-2">
                    {["G1","G2","G3","G4","G5"].map(g => (
                      <Badge key={g} variant="outline" className="text-[10px] border-[oklch(0.3_0.05_255)]">{g}</Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Sources Tab */}
        <TabsContent value="sources" className="space-y-4">
          {sourcesQ.isLoading && <p className="text-gray-400">جاري التحميل...</p>}
          {sourcesQ.data?.sources.length === 0 && <p className="text-gray-400">لا توجد مصادر مسجلة بعد.</p>}
          <div className="space-y-3">
            {(sourcesQ.data?.sources ?? []).map((s: any) => (
              <Card key={s.source_id} className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)] cursor-pointer hover:border-[oklch(0.4_0.1_85)]" onClick={() => { setSelectedSource(s.source_id); setActiveTab("detail"); }}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">{s.source_id}</p>
                    <p className="text-xs text-gray-400">{s.classification} — v{s.current_version}</p>
                    <p className="text-xs text-gray-500 mt-1">{s.purpose?.substring(0, 80)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={STATUS_COLORS[s.status] ?? "bg-gray-600"}>{STATUS_LABELS[s.status] ?? s.status}</Badge>
                    {s.status === "PENDING" && (
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" className="text-green-400 border-green-700" onClick={(e) => { e.stopPropagation(); verifyMut.mutate({ sourceId: s.source_id }); }}>
                          <CheckCircle2 className="w-3 h-3 mr-1" /> اعتماد
                        </Button>
                        <Button size="sm" variant="outline" className="text-red-400 border-red-700" onClick={(e) => { e.stopPropagation(); const r = prompt("سبب الرفض:"); if (r) rejectMut.mutate({ sourceId: s.source_id, reason: r }); }}>
                          <XCircle className="w-3 h-3 mr-1" /> رفض
                        </Button>
                      </div>
                    )}
                    {s.status === "VERIFIED" && (
                      <Button size="sm" variant="outline" className="text-orange-400 border-orange-700" onClick={(e) => { e.stopPropagation(); const r = prompt("سبب السحب:"); if (r) revokeMut.mutate({ sourceId: s.source_id, reason: r }); }}>
                        <RotateCcw className="w-3 h-3 mr-1" /> سحب
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Register Source Tab */}
        <TabsContent value="register" className="space-y-4">
          <Card className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
            <CardHeader><CardTitle className="text-white">تسجيل مصدر جديد</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Input placeholder="معرّف المصدر (مثال: accounting-policy-2026)" value={newSource.sourceId} onChange={e => setNewSource(p => ({ ...p, sourceId: e.target.value }))} className="bg-[oklch(0.08_0.02_255)] text-white" />
              <Select value={newSource.classification} onValueChange={v => setNewSource(p => ({ ...p, classification: v }))}>
                <SelectTrigger className="bg-[oklch(0.08_0.02_255)] text-white"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="CANONICAL_RUNTIME_EVIDENCE">دليل تشغيلي</SelectItem>
                  <SelectItem value="CANONICAL_REPOSITORY_SOURCE">مصدر مستودع</SelectItem>
                  <SelectItem value="OWNER_APPROVED_SOURCE">مصدر معتمد من المالك</SelectItem>
                  <SelectItem value="TENANT_APPROVED_SOURCE">مصدر معتمد من المستأجر</SelectItem>
                </SelectContent>
              </Select>
              <Input placeholder="الغرض" value={newSource.purpose} onChange={e => setNewSource(p => ({ ...p, purpose: e.target.value }))} className="bg-[oklch(0.08_0.02_255)] text-white" />
              <Input placeholder="العلامات (مفصولة بفاصلة)" value={newSource.tags} onChange={e => setNewSource(p => ({ ...p, tags: e.target.value }))} className="bg-[oklch(0.08_0.02_255)] text-white" />
              <Textarea placeholder="محتوى المصدر" value={newSource.content} onChange={e => setNewSource(p => ({ ...p, content: e.target.value }))} className="bg-[oklch(0.08_0.02_255)] text-white min-h-[200px]" />
              <Button onClick={() => { registerMut.mutate({ ...newSource, classification: newSource.classification as any, tags: newSource.tags.split(",").map(t => t.trim()).filter(Boolean) }); }} disabled={registerMut.isPending} className="bg-[oklch(0.35_0.15_255)]">
                <Upload className="w-4 h-4 mr-2" /> تسجيل المصدر
              </Button>
              {registerMut.data && (
                <div className="mt-4 p-3 bg-[oklch(0.08_0.02_255)] rounded-lg text-sm">
                  <p className="text-white">الحالة: <Badge className={STATUS_COLORS[(registerMut.data as any).status ?? ''] ?? "bg-gray-600"}>{STATUS_LABELS[(registerMut.data as any).status ?? ''] ?? registerMut.data.status}</Badge></p>
                  <p className="text-gray-400 mt-1">SHA-256: <code className="text-xs">{(registerMut.data as any).sha256}</code></p>
                  <p className="text-gray-400">Correlation: {(registerMut.data as any).correlationId}</p>
                  {(registerMut.data as any).gates && (
                    <div className="mt-2 space-y-1">
                      {((registerMut.data as any).gates ?? []).map((g: any) => (
                        <div key={g.gateId} className="flex items-center gap-2">
                          {g.status === "PASS" ? <CheckCircle2 className="w-3 h-3 text-green-500" /> : <XCircle className="w-3 h-3 text-red-500" />}
                          <span className="text-xs text-gray-300">{g.gateId}: {g.detail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Source Detail Tab */}
        <TabsContent value="detail" className="space-y-4">
          {detailQ.isLoading && <p className="text-gray-400">جاري التحميل...</p>}
          {detailQ.data?.source && (
            <>
              <Card className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-white">{(detailQ.data.source as any).source_id}</CardTitle>
                    <Badge className={STATUS_COLORS[(detailQ.data.source as any).status] ?? "bg-gray-600"}>{STATUS_LABELS[(detailQ.data.source as any).status] ?? (detailQ.data.source as any).status}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p className="text-gray-300">التصنيف: {(detailQ.data.source as any).classification}</p>
                  <p className="text-gray-300">الغرض: {(detailQ.data.source as any).purpose}</p>
                  <p className="text-gray-300">الإصدار الحالي: v{(detailQ.data.source as any).current_version}</p>
                </CardContent>
              </Card>

              {/* Gate Results */}
              <Card className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
                <CardHeader><CardTitle className="text-white text-sm">نتائج البوابات G1-G5</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {(detailQ.data.gates ?? []).slice(0, 5).map((g: any) => (
                    <div key={g.gate_id} className="flex items-center gap-3 p-2 bg-[oklch(0.08_0.02_255)] rounded">
                      {g.status === "PASS" ? <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" /> : <XCircle className="w-4 h-4 text-red-500 shrink-0" />}
                      <div>
                        <p className="text-xs font-semibold text-white">{g.gate_id}</p>
                        <p className="text-xs text-gray-400">{g.detail}</p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Version History */}
              <Card className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
                <CardHeader><CardTitle className="text-white text-sm">تاريخ الإصدارات</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {(detailQ.data.versions ?? []).map((v: any) => (
                    <div key={v.id} className="flex items-center justify-between p-2 bg-[oklch(0.08_0.02_255)] rounded">
                      <div>
                        <p className="text-xs text-white">v{v.version} — <code className="text-[10px] text-gray-400">{v.sha256?.substring(0, 16)}...</code></p>
                        <p className="text-xs text-gray-500">{v.change_description ?? "إصدار أولي"}</p>
                      </div>
                      <Badge className={STATUS_COLORS[v.status] ?? "bg-gray-600"} variant="outline">{STATUS_LABELS[v.status] ?? v.status}</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Audit Log */}
              <Card className="bg-[oklch(0.1_0.02_255)] border-[oklch(0.2_0.03_255)]">
                <CardHeader><CardTitle className="text-white text-sm">سجل التدقيق</CardTitle></CardHeader>
                <CardContent className="space-y-1">
                  {(detailQ.data.audit ?? []).map((a: any) => (
                    <div key={a.id} className="text-xs text-gray-400 p-1 border-b border-[oklch(0.15_0.02_255)]">
                      <span className="text-white">{a.action}</span> — {a.detail?.substring(0, 60)} — <span className="text-gray-500">{a.correlation_id}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
