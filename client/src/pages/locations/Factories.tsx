import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Factory,
  PackagePlus,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Plug,
  ArrowLeft,
  Activity,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

const STATUS_LABELS: Record<string, string> = {
  PLANNED: "مخططة",
  IN_PROGRESS: "قيد الإنتاج",
  COMPLETED: "مكتملة",
  CANCELLED: "ملغاة",
};

const FACTORY_INTEGRATION_IDS = new Set([
  "n8n",
  "email",
  "zatca",
  "retail_erp_generic",
  "retail_nvr_onvif",
  "retail_iot_sensor",
  "retail_signed_export",
  "retail_custom_readonly",
]);


function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function EngineCard({
  title,
  detail,
  status,
  ready,
  onOpen,
  icon: Icon,
}: {
  title: string;
  detail: string;
  status: string;
  ready: boolean;
  onOpen?: () => void;
  icon: typeof Factory;
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700">
          <Icon className="h-5 w-5" />
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
          {status}
        </span>
      </div>
      <p className="mt-3 font-black text-slate-950">{title}</p>
      <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>
      {onOpen ? (
        <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-700">
          فتح المحرك <ArrowLeft className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </>
  );

  return onOpen ? (
    <button type="button" onClick={onOpen} className="rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md">
      {content}
    </button>
  ) : (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">{content}</article>
  );
}

export default function Factories() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [productForm, setProductForm] = useState({
    sku: "",
    name: "",
    category: "",
    unit: "piece",
  });
  const [batchForm, setBatchForm] = useState({
    batchCode: "",
    productId: "",
    plannedQuantity: "",
  });
  const [producedByBatch, setProducedByBatch] = useState<Record<number, string>>({});

  const summary = trpc.manufacturing.summary.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const products = trpc.manufacturing.listProducts.useQuery(
    { search, limit: 100 },
    { staleTime: 15_000, retry: 1 },
  );
  const batches = trpc.manufacturing.listBatches.useQuery(
    { search, limit: 100 },
    { staleTime: 15_000, retry: 1 },
  );

  const readiness = trpc.manufacturing.readiness.useQuery(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const modules = trpc.modules.current.useQuery(undefined, {
    staleTime: 30_000,
    retry: 1,
  });
  const aiEnabled = modules.data?.enabledModules.includes("ai_services") ?? false;
  const integrationsEnabled = modules.data?.enabledModules.includes("integrations") ?? false;
  const monitoringEnabled = modules.data?.enabledModules.includes("monitoring") ?? false;
  const aiCatalog = trpc.chat.catalog.useQuery(undefined, {
    enabled: aiEnabled,
    staleTime: 60_000,
    retry: 1,
  });
  const integrationCenter = trpc.integrations.connectionCenter.useQuery(undefined, {
    enabled: integrationsEnabled,
    staleTime: 30_000,
    retry: 1,
  });

  const activeConnections = (integrationCenter.data?.connections ?? [])
    .filter((connection) => FACTORY_INTEGRATION_IDS.has(connection.integration_type) && connection.status === "ACTIVE").length;
  const configuredFactoryConnections = (integrationCenter.data?.connections ?? [])
    .filter((connection) => FACTORY_INTEGRATION_IDS.has(connection.integration_type)).length;
  const tenantName = modules.data?.tenant.name ?? "المصنع";
  const productionReady = readiness.data?.products === true && readiness.data?.productionBatches === true;
  const aiReady = aiEnabled && !aiCatalog.isLoading && !aiCatalog.isError && (aiCatalog.data?.services.length ?? 0) > 0;
  const integrationReady = integrationsEnabled && !integrationCenter.isLoading && !integrationCenter.isError;

  const refresh = async () => {
    await Promise.all([
      utils.manufacturing.summary.invalidate(),
      utils.manufacturing.readiness.invalidate(),
      utils.manufacturing.listProducts.invalidate(),
      utils.manufacturing.listBatches.invalidate(),
      utils.modules.current.invalidate(),
      utils.chat.catalog.invalidate(),
      utils.integrations.connectionCenter.invalidate(),
    ]);
  };

  const createProduct = trpc.manufacturing.createProduct.useMutation({
    onSuccess: async () => {
      setProductForm({ sku: "", name: "", category: "", unit: "piece" });
      await refresh();
    },
  });

  const createBatch = trpc.manufacturing.createBatch.useMutation({
    onSuccess: async () => {
      setBatchForm({ batchCode: "", productId: "", plannedQuantity: "" });
      await refresh();
    },
  });

  const updateBatch = trpc.manufacturing.updateBatch.useMutation({
    onSuccess: refresh,
  });

  const submitProduct = (event: FormEvent) => {
    event.preventDefault();
    createProduct.mutate({
      sku: productForm.sku,
      name: productForm.name,
      category: productForm.category || undefined,
      unit: productForm.unit,
    });
  };

  const submitBatch = (event: FormEvent) => {
    event.preventDefault();
    const productId = Number(batchForm.productId);
    const plannedQuantity = Number(batchForm.plannedQuantity || 0);
    if (!Number.isInteger(productId) || productId <= 0) return;
    createBatch.mutate({
      batchCode: batchForm.batchCode,
      productId,
      plannedQuantity,
    });
  };

  const queryError =
    summary.error?.message ||
    products.error?.message ||
    batches.error?.message;

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Factory className="h-7 w-7 text-blue-600" />
            <h1 className="text-2xl font-bold">تشغيل {tenantName}</h1>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            هذه واجهة المصنع المركزة: الإنتاج أولاً، ثم الذكاء والربط والمراقبة.
            الخدمات غير المرتبطة بعمل المصنع لا تظهر هنا، ولا تُعرض أي حالة على أنها جاهزة
            إلا إذا أعادها المحرك أو الموصل الفعلي من الخادم.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold"
        >
          <RefreshCw className="h-4 w-4" />
          تحديث
        </button>
      </header>

      <ErrorBanner message={queryError} />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-black text-slate-950">المحركات الفعلية</h2>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            هذه الحالات مقروءة من خدمات HRB الحالية وليست شارات ثابتة.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <EngineCard
            title="محرك الإنتاج"
            detail={productionReady ? "جداول المنتجات ودفعات الإنتاج متاحة للمؤسسة الحالية." : readiness.isError ? "تعذر التحقق من بنية الإنتاج الآن." : "يجري التحقق من بنية الإنتاج."}
            status={productionReady ? "جاهز" : readiness.isError ? "يحتاج مراجعة" : "جارٍ الفحص"}
            ready={productionReady}
            icon={Factory}
          />
          <EngineCard
            title="محرك الذكاء"
            detail={aiReady ? `${aiCatalog.data?.services.length ?? 0} خدمة ذكية متاحة ضمن صلاحيات المؤسسة.` : aiEnabled ? "الوحدة مفعلة لكن الكتالوج لم يثبت جاهزيته بعد." : "وحدة الذكاء غير مفعلة ضمن نطاق المصنع."}
            status={aiReady ? "جاهز" : aiEnabled ? "جارٍ التحقق" : "غير مفعّل"}
            ready={aiReady}
            onOpen={aiEnabled ? () => navigate("/sectors/ai") : undefined}
            icon={Sparkles}
          />
          <EngineCard
            title="محرك الربط"
            detail={integrationReady ? `${activeConnections} موصل مصنع بحالة ACTIVE من أصل ${configuredFactoryConnections} موصل مسجل للمصنع.` : integrationsEnabled ? "يجري قراءة حالة موصلات المصنع من مركز التكامل." : "وحدة التكاملات غير مفعلة ضمن نطاق المصنع."}
            status={integrationReady ? "الحالة مقروءة" : integrationsEnabled ? "جارٍ الفحص" : "غير مفعّل"}
            ready={integrationReady}
            onOpen={integrationsEnabled ? () => navigate("/integrations") : undefined}
            icon={Plug}
          />
          <EngineCard
            title="المراقبة والتصوير"
            detail={monitoringEnabled ? "المراقبة مفعلة للمصنع؛ افتح الحالة الفعلية للحساسات والكاميرات." : "وحدة المراقبة غير مفعلة ضمن نطاق المصنع."}
            status={monitoringEnabled ? "مفعلة" : "غير مفعّلة"}
            ready={monitoringEnabled}
            onOpen={monitoringEnabled ? () => navigate("/monitoring") : undefined}
            icon={Activity}
          />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard label="المنتجات" value={summary.data?.productCount ?? "—"} />
        <MetricCard label="دفعات الإنتاج" value={summary.data?.batchCount ?? "—"} />
        <MetricCard label="مخططة" value={summary.data?.plannedCount ?? "—"} />
        <MetricCard label="قيد الإنتاج" value={summary.data?.inProgressCount ?? "—"} />
        <MetricCard label="مكتملة" value={summary.data?.completedCount ?? "—"} />
        <MetricCard
          label="إجمالي المنجز"
          value={summary.data?.producedQuantity ?? "—"}
          hint={summary.data ? `من مخطط ${summary.data.plannedQuantity}` : undefined}
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <form onSubmit={submitProduct} className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-blue-600" />
            <h2 className="font-bold">إضافة منتج تصنيع</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input required value={productForm.sku} onChange={(event) => setProductForm((state) => ({ ...state, sku: event.target.value }))} placeholder="رمز المنتج SKU" className="min-h-11 rounded-xl border bg-background px-3" />
            <input required value={productForm.name} onChange={(event) => setProductForm((state) => ({ ...state, name: event.target.value }))} placeholder="اسم المنتج" className="min-h-11 rounded-xl border bg-background px-3" />
            <input value={productForm.category} onChange={(event) => setProductForm((state) => ({ ...state, category: event.target.value }))} placeholder="التصنيف" className="min-h-11 rounded-xl border bg-background px-3" />
            <input value={productForm.unit} onChange={(event) => setProductForm((state) => ({ ...state, unit: event.target.value }))} placeholder="الوحدة" className="min-h-11 rounded-xl border bg-background px-3" />
          </div>
          <ErrorBanner message={createProduct.error?.message} />
          <button disabled={createProduct.isPending} className="min-h-11 w-full rounded-xl bg-blue-600 px-4 font-semibold text-white disabled:opacity-60">
            {createProduct.isPending ? "جارٍ الحفظ…" : "حفظ المنتج"}
          </button>
        </form>

        <form onSubmit={submitBatch} className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-blue-600" />
            <h2 className="font-bold">إنشاء دفعة إنتاج</h2>
          </div>
          <input required value={batchForm.batchCode} onChange={(event) => setBatchForm((state) => ({ ...state, batchCode: event.target.value }))} placeholder="رقم الدفعة" className="min-h-11 w-full rounded-xl border bg-background px-3" />
          <select required value={batchForm.productId} onChange={(event) => setBatchForm((state) => ({ ...state, productId: event.target.value }))} className="min-h-11 w-full rounded-xl border bg-background px-3">
            <option value="">اختر المنتج</option>
            {(products.data ?? []).map((product) => (
              <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>
            ))}
          </select>
          <input type="number" min="0" step="0.001" value={batchForm.plannedQuantity} onChange={(event) => setBatchForm((state) => ({ ...state, plannedQuantity: event.target.value }))} placeholder="الكمية المخططة" className="min-h-11 w-full rounded-xl border bg-background px-3" />
          <ErrorBanner message={createBatch.error?.message} />
          <button disabled={createBatch.isPending || !(products.data?.length)} className="min-h-11 w-full rounded-xl bg-blue-600 px-4 font-semibold text-white disabled:opacity-60">
            {createBatch.isPending ? "جارٍ الإنشاء…" : "إنشاء الدفعة"}
          </button>
        </form>
      </section>

      <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Boxes className="h-5 w-5 text-blue-600" />
            <h2 className="font-bold">المنتجات ودفعات الإنتاج</h2>
          </div>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالمنتج أو SKU أو رقم الدفعة" className="min-h-10 min-w-[240px] rounded-xl border bg-background px-3 text-sm" />
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-bold">المنتجات</h3>
            {(products.data ?? []).length === 0 && !products.isLoading ? (
              <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">لا توجد منتجات مطابقة. أضف أول منتج من النموذج أعلاه.</p>
            ) : (
              (products.data ?? []).map((product) => (
                <article key={product.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{product.name}</p>
                    <p className="text-xs text-muted-foreground">{product.sku} · {product.category || "بدون تصنيف"} · {product.unit}</p>
                  </div>
                </article>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold">دفعات الإنتاج</h3>
            {(batches.data ?? []).length === 0 && !batches.isLoading ? (
              <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">لا توجد دفعات إنتاج مطابقة.</p>
            ) : (
              (batches.data ?? []).map((batch) => (
                <article key={batch.id} className="space-y-3 rounded-xl border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{batch.batchCode}</p>
                      <p className="text-xs text-muted-foreground">{batch.productSku} — {batch.productName}</p>
                    </div>
                    <span className="rounded-full border px-2 py-1 text-xs font-semibold">{STATUS_LABELS[batch.status] ?? batch.status}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-muted p-2">مخطط: {batch.plannedQuantity ?? "0"}</div>
                    <div className="rounded-lg bg-muted p-2">منجز: {batch.producedQuantity ?? "0"}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {batch.status === "PLANNED" && (
                      <button type="button" onClick={() => updateBatch.mutate({ id: batch.id, status: "IN_PROGRESS" })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold">
                        <PlayCircle className="h-4 w-4" />بدء الإنتاج
                      </button>
                    )}
                    {batch.status === "IN_PROGRESS" && (
                      <>
                        <input type="number" min="0" step="0.001" value={producedByBatch[batch.id] ?? ""} onChange={(event) => setProducedByBatch((state) => ({ ...state, [batch.id]: event.target.value }))} placeholder="الكمية المنجزة" className="min-h-9 w-36 rounded-lg border bg-background px-2 text-xs" />
                        <button type="button" onClick={() => updateBatch.mutate({ id: batch.id, status: "COMPLETED", producedQuantity: Number(producedByBatch[batch.id] ?? 0) })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold">
                          <CheckCircle2 className="h-4 w-4" />إكمال
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
        <ErrorBanner message={updateBatch.error?.message} />
      </section>
    </div>
  );
}
