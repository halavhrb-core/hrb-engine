import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plug, Key, Plus, RefreshCw, XCircle } from "lucide-react";
import {
  SectorPagination,
  SectorPageShell,
  SectorPageState,
} from "@/components/business/SectorPageState";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function IntegrationsSector() {
  const [tab, setTab] = useState<"integrations" | "apikeys">("integrations");
  const [openKey, setOpenKey] = useState(false);
  const [newKey, setNewKey] = useState({
    name: "",
    scopes: [] as string[],
    rateLimit: 1000,
    expiresAt: "",
  });
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const stats = trpc.integrations.getStats.useQuery();
  const integrations = trpc.integrations.list.useQuery();
  const apiKeys = trpc.integrations.listApiKeys.useQuery();
  const utils = trpc.useUtils();

  const updateStatus = trpc.integrations.updateStatus.useMutation({
    onSuccess: () => {
      utils.integrations.list.invalidate();
      toast.success("تم تحديث الحالة");
    },
  });
  const createApiKey = trpc.integrations.createApiKey.useMutation({
    onSuccess: d => {
      utils.integrations.listApiKeys.invalidate();
      utils.integrations.getStats.invalidate();
      setCreatedKey((d as any).key);
      toast.success("تم إنشاء مفتاح API");
    },
  });
  const revokeApiKey = trpc.integrations.revokeApiKey.useMutation({
    onSuccess: () => {
      utils.integrations.listApiKeys.invalidate();
      toast.success("تم إلغاء المفتاح");
    },
  });

  const s = stats.data as any;
  const loading =
    stats.isLoading || integrations.isLoading || apiKeys.isLoading;
  const error = stats.error || integrations.error || apiKeys.error;
  const visibleIntegrations = ((integrations.data as any[]) || []).filter(
    item =>
      (statusFilter === "ALL" || item.status === statusFilter) &&
      String(item.name || "")
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase())
  );
  const statusLabel: Record<string, string> = {
    ACTIVE: "متصل",
    INACTIVE: "غير متصل",
    NOT_CONFIGURED: "يحتاج إعدادًا",
    ERROR: "متعطل",
  };
  const pageSize = 6;
  const pagedIntegrations = visibleIntegrations.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  return (
    <SectorPageShell
      title="التكاملات"
      description="Integrations · حالة الموصلات دون عرض بيانات الاعتماد"
    >
      <SectorPageState
        loading={loading}
        error={error}
        onRetry={() => {
          stats.refetch();
          integrations.refetch();
          apiKeys.refetch();
        }}
      />
      {!loading && !error && (
        <div>
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="sr-only">إجراءات التكاملات</h2>
            </div>
            <Dialog
              open={openKey}
              onOpenChange={v => {
                setOpenKey(v);
                if (!v) setCreatedKey(null);
              }}
            >
              <DialogTrigger asChild>
                <Button className="bg-blue-600 hover:bg-blue-700">
                  <Plus className="w-4 h-4 ml-2" />
                  مفتاح API جديد
                </Button>
              </DialogTrigger>
              <DialogContent
                className="bg-background border-border text-foreground"
                dir="rtl"
              >
                <DialogHeader>
                  <DialogTitle>إنشاء مفتاح API</DialogTitle>
                </DialogHeader>
                {createdKey ? (
                  <div className="space-y-3">
                    <div className="bg-green-900/30 border border-green-700 rounded-lg p-4">
                      <div className="text-green-300 text-sm font-medium mb-2">
                        ✅ تم إنشاء المفتاح — انسخه الآن، لن يظهر مرة أخرى
                      </div>
                      <code className="text-foreground text-xs break-all bg-slate-900 p-2 rounded block">
                        {createdKey}
                      </code>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => {
                        navigator.clipboard.writeText(createdKey);
                        toast.success("تم النسخ");
                      }}
                    >
                      نسخ المفتاح
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full border-slate-600"
                      onClick={() => {
                        setOpenKey(false);
                        setCreatedKey(null);
                      }}
                    >
                      إغلاق
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Input
                      placeholder="اسم المفتاح (مثال: n8n-webhook)"
                      value={newKey.name}
                      onChange={e =>
                        setNewKey({ ...newKey, name: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      type="number"
                      placeholder="حد الطلبات/ساعة"
                      value={newKey.rateLimit}
                      onChange={e =>
                        setNewKey({
                          ...newKey,
                          rateLimit: Number(e.target.value),
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      type="date"
                      placeholder="تاريخ الانتهاء (اختياري)"
                      value={newKey.expiresAt}
                      onChange={e =>
                        setNewKey({ ...newKey, expiresAt: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={() => createApiKey.mutate(newKey)}
                      disabled={!newKey.name}
                    >
                      إنشاء
                    </Button>
                  </div>
                )}
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {[
              {
                label: "إجمالي التكاملات",
                value: s?.total ?? 0,
                color: "blue",
              },
              { label: "نشطة", value: s?.active ?? 0, color: "green" },
              {
                label: "غير مهيأة",
                value: s?.not_configured ?? 0,
                color: "orange",
              },
              {
                label: "مفاتيح API النشطة",
                value: s?.active_keys ?? 0,
                color: "purple",
              },
            ].map((k, i) => (
              <Card key={i} className="bg-card border-border">
                <CardContent className="p-4">
                  <div className="text-2xl font-bold text-foreground">
                    {k.value}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {k.label}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex gap-2 mb-6">
            {[
              ["integrations", "التكاملات"],
              ["apikeys", "مفاتيح API"],
            ].map(([key, label]) => (
              <Button
                key={key}
                variant={tab === key ? "default" : "outline"}
                onClick={() => setTab(key as any)}
                className={
                  tab === key
                    ? "bg-blue-600"
                    : "border-slate-600 text-muted-foreground hover:bg-slate-700"
                }
              >
                {label}
              </Button>
            ))}
          </div>

          {tab === "integrations" && (
            <div>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row">
                <label htmlFor="integration-search" className="sr-only">
                  بحث في التكاملات
                </label>
                <Input
                  id="integration-search"
                  type="search"
                  value={search}
                  onChange={e => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="بحث في التكاملات…"
                  className="sm:max-w-sm"
                />
                <Select
                  value={statusFilter}
                  onValueChange={value => {
                    setStatusFilter(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    className="sm:w-52"
                    aria-label="تصفية حسب الحالة"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">كل الحالات</SelectItem>
                    <SelectItem value="ACTIVE">متصل</SelectItem>
                    <SelectItem value="INACTIVE">غير متصل</SelectItem>
                    <SelectItem value="NOT_CONFIGURED">
                      يحتاج إعدادًا
                    </SelectItem>
                    <SelectItem value="ERROR">متعطل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pagedIntegrations.map((intg: any) => (
                  <Card key={intg.id} className="bg-card border-border">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-foreground text-base flex items-center gap-2">
                          <Plug className="w-4 h-4 text-blue-400" />
                          {intg.name}
                        </CardTitle>
                        <Badge
                          className={
                            intg.status === "ACTIVE"
                              ? "bg-green-900/50 text-green-300"
                              : intg.status === "ERROR"
                                ? "bg-red-900/50 text-red-300"
                                : "bg-slate-700 text-muted-foreground"
                          }
                        >
                          {statusLabel[intg.status] ?? "يحتاج إعدادًا"}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {intg.category}
                      </div>
                    </CardHeader>
                    <CardContent>
                      {intg.description && (
                        <p className="text-xs text-muted-foreground mb-3">
                          {intg.description}
                        </p>
                      )}
                      <p className="mb-3 text-xs text-muted-foreground">
                        آخر فحص:{" "}
                        {intg.last_checked_at
                          ? new Date(intg.last_checked_at).toLocaleString(
                              "ar-SA"
                            )
                          : "لم يُفحص بعد"}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled
                          title="اختبار الاتصال ينتظر عقد API آمنًا من النواة"
                        >
                          <RefreshCw className="w-3 h-3 ml-1" />
                          اختبار الاتصال
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-red-600 text-red-300 hover:bg-red-900/30 h-7 text-xs"
                          onClick={() =>
                            updateStatus.mutate({
                              id: intg.id,
                              status: "INACTIVE",
                            })
                          }
                        >
                          <XCircle className="w-3 h-3 ml-1" />
                          إيقاف
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
                {visibleIntegrations.length === 0 && (
                  <div className="col-span-3">
                    <SectorPageState
                      empty
                      emptyTitle="لا توجد تكاملات مطابقة للبحث والفلاتر"
                    />
                  </div>
                )}
              </div>
              <SectorPagination
                page={page}
                pageSize={pageSize}
                total={visibleIntegrations.length}
                onPageChange={setPage}
              />
            </div>
          )}

          {tab === "apikeys" && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    {[
                      "الاسم",
                      "البادئة",
                      "حد الطلبات",
                      "آخر استخدام",
                      "الانتهاء",
                      "الحالة",
                      "إجراء",
                    ].map(h => (
                      <th key={h} className="text-right py-3 px-4 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {((apiKeys.data as any[]) || []).map((k: any) => (
                    <tr
                      key={k.id}
                      className="border-b border-border hover:bg-muted/50"
                    >
                      <td className="py-3 px-4 text-foreground font-medium">
                        {k.name}
                      </td>
                      <td className="py-3 px-4 font-mono text-blue-300">
                        {k.key_prefix}...
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {Number(k.rate_limit).toLocaleString()}/ساعة
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">
                        {k.last_used_at
                          ? new Date(k.last_used_at).toLocaleString("ar-SA")
                          : "لم يُستخدم"}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">
                        {k.expires_at
                          ? new Date(k.expires_at).toLocaleDateString("ar-SA")
                          : "لا ينتهي"}
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          className={
                            k.is_active
                              ? "bg-green-900/50 text-green-300"
                              : "bg-red-900/50 text-red-300"
                          }
                        >
                          {k.is_active ? "نشط" : "ملغى"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        {k.is_active && (
                          <Button
                            size="sm"
                            className="bg-red-700 hover:bg-red-600 h-7 px-2 text-xs"
                            onClick={() => revokeApiKey.mutate({ id: k.id })}
                          >
                            <XCircle className="w-3 h-3 ml-1" />
                            إلغاء
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {((apiKeys.data as any[]) || []).length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="text-center py-12 text-muted-foreground"
                      >
                        لا توجد مفاتيح API — أنشئ مفتاحاً جديداً
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </SectorPageShell>
  );
}
