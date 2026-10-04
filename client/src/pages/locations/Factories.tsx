import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Brain,
  Calculator,
  Camera,
  ClipboardList,
  Factory,
  PackagePlus,
  PlayCircle,
  Plug,
  RefreshCw,
  Users,
  Warehouse,
  Wrench,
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
  state,
  detail,
  onOpen,
  icon: Icon,
}: {
  title: string;
  state: "READY" | "ATTENTION" | "LOADING";
  detail: string;
  onOpen: () => void;
  icon: typeof Factory;
}) {
  const stateView = state === "READY"
    ? { label: "جاهز فعلياً", className: "bg-emerald-50 text-emerald-700 border-emerald-200" }
    : state === "ATTENTION"
      ? { label: "يحتاج إكمال", className: "bg-amber-50 text-amber-800 border-amber-200" }
      : { label: "جارٍ التحقق", className: "bg-slate-50 text-slate-600 border-slate-200" };

  return (
    <button type="button" onClick={onOpen} className="rounded-2xl border bg-card p-4 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700">
          <Icon className="h-5 w-5" />
        </span>
        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${stateView.className}`}>{stateView.label}</span>
      </div>
      <p className="mt-3 font-black">{title}</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
    </button>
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
  const manufacturingReadiness = trpc.manufacturing.readiness.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const inventoryStats = trpc.inventory.getStats.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const purchasingReadiness = trpc.purchasing.readiness.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const purchaseOrders = trpc.purchasing.listOrders.useQuery({ limit: 20 }, {
    staleTime: 15_000,
    retry: 1,
  });
  const maintenanceSummary = trpc.maintenance.summary.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const financialSummary = trpc.accounting.getFinancialSummary.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const hrStats = trpc.hr.getStats.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const advisorStatus = trpc.tenantAdvisor.status.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const integrationCenter = trpc.integrations.connectionCenter.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
  });
  const modules = trpc.modules.current.useQuery(undefined, {
    staleTime: 30_000,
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

  const refresh = async () => {
    await Promise.all([
      utils.manufacturing.summary.invalidate(),
      utils.manufacturing.listProducts.invalidate(),
      utils.manufacturing.listBatches.invalidate(),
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

  const inventory = inventoryStats.data as {
    total_items?: number;
    total_value?: number | string;
    warehouses?: number;
    low_stock?: number;
  } | undefined;
  const activeConnections = (integrationCenter.data?.connections ?? [])
    .filter(connection => String(connection.status).toUpperCase() === "ACTIVE").length;
  const factoryConnectorIds = new Set([
    "microsoft", "google_maps", "n8n", "email", "whatsapp", "zatca",
    "retail_nvr_onvif", "retail_iot_sensor", "retail_signed_export", "retail_custom_readonly",
  ]);
  const factoryConnectorCount = (integrationCenter.data?.catalog ?? [])
    .filter(connection => factoryConnectorIds.has(connection.id)).length;
  const productionReady = manufacturingReadiness.data?.products === true
    && manufacturingReadiness.data?.productionBatches === true;
  const purchasingReady = purchasingReadiness.data?.suppliers === true
    && purchasingReadiness.data?.orders === true
    && purchasingReadiness.data?.lines === true
    && purchasingReadiness.data?.inventory === true
    && purchasingReadiness.data?.warehouses === true;
  const financeReady = financialSummary.isSuccess;
  const hrReady = hrStats.isSuccess;
  const aiReady = advisorStatus.data?.ai.canUseAdvisor === true;
  const captureReady = advisorStatus.data?.capture.startAllowed === true;
  const factoryMode = modules.data?.activityTemplate === "FACTORY";

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Factory className="h-7 w-7 text-blue-600" />
            <h1 className="text-2xl font-bold">مركز التصنيع والإنتاج</h1>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            الواجهة التشغيلية الموحدة للمنتجات ودفعات الإنتاج. جميع البيانات
            مربوطة بالمؤسسة الحالية وتخضع لصلاحية التصنيع وبوابة القبول النظامي.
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

      <section className="rounded-3xl border border-blue-100 bg-gradient-to-l from-blue-50 via-white to-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black text-blue-700">الحالة التشغيلية الحقيقية</p>
            <h2 className="mt-1 text-xl font-black">محركات المصنع</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              هذه البطاقات تقرأ من محركات HRB نفسها: الإنتاج والمخزون والمشتريات والصيانة والمالية والموظفين والذكاء والربط والتصوير.
              لا تُعرض حالة «جاهز» اعتماداً على اسم الخدمة أو وجود صفحة فقط.
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1.5 text-xs font-bold ${factoryMode ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
            {factoryMode ? "قالب النشاط: مصنع" : "قالب المصنع غير مثبت"}
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
          <EngineCard
            title="محرك الإنتاج"
            state={manufacturingReadiness.isLoading ? "LOADING" : productionReady ? "READY" : "ATTENTION"}
            detail={productionReady
              ? `${summary.data?.inProgressCount ?? 0} دفعات قيد الإنتاج · ${summary.data?.productCount ?? 0} منتجات`
              : "جداول المنتجات ودفعات الإنتاج تحتاج مراجعة."}
            onOpen={() => navigate("/sectors/manufacturing")}
            icon={Factory}
          />
          <EngineCard
            title="محرك المواد والمخزون"
            state={inventoryStats.isLoading ? "LOADING" : inventoryStats.isSuccess ? "READY" : "ATTENTION"}
            detail={inventoryStats.isSuccess
              ? `${inventory?.total_items ?? 0} صنف · ${inventory?.warehouses ?? 0} مستودعات · ${inventory?.low_stock ?? 0} تحت الحد`
              : "تعذر قراءة رصيد المخزون الآن."}
            onOpen={() => navigate("/inventory")}
            icon={Warehouse}
          />
          <EngineCard
            title="محرك المشتريات"
            state={purchasingReadiness.isLoading ? "LOADING" : purchasingReady ? "READY" : "ATTENTION"}
            detail={purchasingReady
              ? `${purchaseOrders.data?.length ?? 0} أمر شراء ظاهر في آخر قائمة`
              : "عقد الموردين أو أوامر الشراء أو المخزون يحتاج إكمالاً."}
            onOpen={() => navigate("/warehouse/purchase-orders")}
            icon={ClipboardList}
          />
          <EngineCard
            title="محرك الصيانة"
            state={maintenanceSummary.isLoading ? "LOADING" : maintenanceSummary.isSuccess ? "READY" : "ATTENTION"}
            detail={maintenanceSummary.isSuccess
              ? `${maintenanceSummary.data?.activeAssets ?? 0} أصل · ${maintenanceSummary.data?.openOrders ?? 0} أوامر مفتوحة · ${maintenanceSummary.data?.overdueOrders ?? 0} متأخرة`
              : "محرك الصيانة الوقائية يحتاج إكمالاً."}
            onOpen={() => navigate("/sectors/maintenance")}
            icon={Wrench}
          />
          <EngineCard
            title="المحرك المالي"
            state={financialSummary.isLoading ? "LOADING" : financeReady ? "READY" : "ATTENTION"}
            detail={financeReady
              ? `قيود معلقة: ${financialSummary.data?.pendingEntries ?? 0} · صافي الربح: ${Number(financialSummary.data?.netProfit ?? 0).toLocaleString("ar-SA")} ر.س`
              : "تعذر قراءة ملخص الحسابات الآن."}
            onOpen={() => navigate("/accounting")}
            icon={Calculator}
          />
          <EngineCard
            title="الموظفون والموارد البشرية"
            state={hrStats.isLoading ? "LOADING" : hrReady ? "READY" : "ATTENTION"}
            detail={hrReady
              ? `${hrStats.data?.active ?? 0} موظف نشط من ${hrStats.data?.total ?? 0}`
              : "تعذر قراءة محرك الموظفين الآن."}
            onOpen={() => navigate("/hr")}
            icon={Users}
          />
          <EngineCard
            title="الذكاء التشغيلي"
            state={advisorStatus.isLoading ? "LOADING" : aiReady ? "READY" : "ATTENTION"}
            detail={aiReady
              ? "مستشار المصنع جاهز ويعمل داخل نطاق المؤسسة."
              : advisorStatus.data?.consent.aiExternalProcessing
                ? "الذكاء مهيأ لكنه ينتظر اكتمال بوابات الجاهزية."
                : "يلزم اعتماد معالجة الذكاء قبل التشغيل."}
            onOpen={() => navigate("/advisor")}
            icon={Brain}
          />
          <EngineCard
            title="الربط والتكامل"
            state={integrationCenter.isLoading ? "LOADING" : integrationCenter.isSuccess ? "READY" : "ATTENTION"}
            detail={integrationCenter.isSuccess
              ? `${activeConnections} موصل متحقق من أصل ${factoryConnectorCount} موصلات مناسبة للمصنع`
              : "تعذر فحص سجل الموصلات الآن."}
            onOpen={() => navigate("/integrations")}
            icon={Plug}
          />
          <EngineCard
            title="الرؤية والتصوير"
            state={advisorStatus.isLoading ? "LOADING" : captureReady ? "READY" : "ATTENTION"}
            detail={captureReady
              ? advisorStatus.data?.capture.latest
                ? `آخر جولة: ${Math.round(advisorStatus.data.capture.latest.completionPercent)}% مكتملة`
                : "التصوير الذكي جاهز لبدء جولة المصنع."
              : advisorStatus.data?.capture.storageConfigured
                ? "التخزين جاهز؛ بقيت بوابة بدء الجولة."
                : "ينتظر إعداد التخزين الآمن."}
            onOpen={() => navigate("/smart-capture")}
            icon={Camera}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate("/sectors/ai")} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white">
            فتح خدمات الذكاء
          </button>
          <button type="button" onClick={() => navigate("/automation-center")} className="rounded-xl border px-4 py-2 text-sm font-bold">
            فتح الأتمتة
          </button>
          <button type="button" onClick={() => navigate("/monitoring/cameras")} className="rounded-xl border px-4 py-2 text-sm font-bold">
            الكاميرات والأجهزة
          </button>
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
