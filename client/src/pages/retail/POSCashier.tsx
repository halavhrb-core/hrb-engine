import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  ExternalLink,
  Minus,
  MonitorSmartphone,
  Plus,
  ReceiptText,
  Printer,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Wifi,
} from "lucide-react";
import BarcodeScanner, { type BarcodeSource } from "@/components/BarcodeScanner";
import { trpc } from "@/lib/trpc";
import {
  MAX_PENDING_POS_SCANS,
  addPOSUnit,
  completePOSScan,
  enqueuePOSScan,
  type CartLine,
  type POSCartState,
  type QueuedPOSScan,
} from "@/lib/retailScanFlow";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  emergencySaleQueueKey,
  enqueueEmergencySale,
  queuedSaleForRetry,
  readEmergencySaleQueue,
  replaceEmergencySaleQueue,
  type QueuedEmergencySale,
} from "@/lib/emergencySaleQueue";

type PaymentMethod = "CASH" | "MADA" | "CARD" | "OTHER";

type CustomerCartSnapshot = {
  version: 1;
  saleRef: string;
  cart: Array<Pick<CartLine, "name" | "quantity" | "sellPrice">>;
  total: number;
  itemCount: number;
  paymentMethod: PaymentMethod;
  updatedAt: string;
};

type PersistedCart = {
  version: 1;
  saleRef: string;
  cart: CartLine[];
  paymentMethod: PaymentMethod;
  sourceKind: BarcodeSource;
  updatedAt: string;
};

function sectorLabel(value: string): string {
  const labels: Record<string, string> = {
    inventory: "المخزون",
    grocery: "البقالة",
    spare_parts: "قطع الغيار",
  };
  return labels[value] ?? "صنف مخزني";
}

function paymentMethodLabel(value: string): string {
  const labels: Record<string, string> = {
    MADA: "مدى",
    CASH: "نقدي",
    CARD: "بطاقة",
    OTHER: "أخرى",
  };
  return labels[value] ?? "طريقة دفع مسجلة";
}

function newSaleRef() {
  const uuid = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `pocket-${uuid}`;
}

function activeCartKey(branchId: number, cashDrawerRef: string) {
  return `hrb:pocket-pos:active:${branchId}:${cashDrawerRef}`;
}

function privateCartKey(saleRef: string) {
  return `hrb:pocket-pos:private:${saleRef}`;
}

function customerCartKey(saleRef: string) {
  return `hrb:pocket-pos:customer:${saleRef}`;
}

function channelName(saleRef: string) {
  return `hrb-pocket-pos:${saleRef}`;
}

function safeRead<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Checkout remains server-authoritative even if browser storage is unavailable.
  }
}

function safeRemove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage cleanup failure cannot invalidate an already committed server sale.
  }
}

function CustomerCartMirror({ saleRef }: { saleRef: string }) {
  const [snapshot, setSnapshot] = useState<CustomerCartSnapshot | null>(() =>
    safeRead<CustomerCartSnapshot>(customerCartKey(saleRef)),
  );

  useEffect(() => {
    const key = customerCartKey(saleRef);
    const refresh = () => setSnapshot(safeRead<CustomerCartSnapshot>(key));
    refresh();

    const onStorage = (event: StorageEvent) => {
      if (event.key === key) refresh();
    };
    window.addEventListener("storage", onStorage);

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(channelName(saleRef));
      channel.onmessage = event => {
        const next = event.data as CustomerCartSnapshot | undefined;
        if (next?.version === 1 && next.saleRef === saleRef) setSnapshot(next);
      };
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [saleRef]);

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white" dir="rtl">
      <section className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 py-5">
          <div>
            <p className="text-xs font-bold text-emerald-300">شاشة عميل HRB</p>
            <h1 className="mt-1 text-2xl font-black">سلتك الآن</h1>
          </div>
          <MonitorSmartphone className="h-8 w-8 text-emerald-300" />
        </header>

        {!snapshot ? (
          <div className="mt-10 rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
            <ShoppingCart className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-4 font-bold">بانتظار بدء السلة من نقطة البيع.</p>
          </div>
        ) : (
          <>
            <div className="mt-6 space-y-3">
              {snapshot.cart.length === 0 ? (
                <div className="rounded-3xl border border-white/10 bg-white/5 p-8 text-center text-slate-300">
                  امسح أول صنف وسيظهر هنا فوراً.
                </div>
              ) : snapshot.cart.map((line, index) => (
                <div key={`${line.name}:${index}`} className="flex items-center justify-between gap-4 rounded-2xl bg-white/10 p-4">
                  <div>
                    <p className="font-bold">{line.name}</p>
                    <p className="mt-1 text-xs text-slate-300">الكمية {line.quantity}</p>
                  </div>
                  <p className="font-black">{(line.sellPrice * line.quantity).toFixed(2)} ر.س</p>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-3xl bg-emerald-400 p-5 text-slate-950">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-bold">الإجمالي الحالي</p>
                  <p className="mt-1 text-xs">{snapshot.itemCount} قطعة</p>
                </div>
                <p className="text-3xl font-black">{snapshot.total.toFixed(2)} ر.س</p>
              </div>
            </div>

            <p className="mt-4 text-center text-xs leading-6 text-slate-400">
              هذه الشاشة تعرض للعميل الأصناف والكميات والسعر والإجمالي فقط. لا تعرض المخزون أو الصندوق أو صلاحيات الموظف.
            </p>
          </>
        )}
      </section>
    </main>
  );
}

export default function POSCashier() {
  const params = new URLSearchParams(window.location.search);
  const customerSaleRef = params.get("customerDisplay");

  const { user } = useAuth();
  const workspace = trpc.retailOperationalControls.myWorkspace.useQuery(undefined, {
    enabled: !customerSaleRef,
    retry: 1,
  });
  const cashierScope = ((workspace.data ?? []) as any[]).find(
    scope => scope.role_key === "CASHIER_BUYER",
  );
  const branchId = Number(cashierScope?.branch_id ?? 0);
  const cashDrawerRef = String(cashierScope?.cash_drawer_ref ?? "");
  const warehouseId = cashierScope?.warehouse_id
    ? Number(cashierScope.warehouse_id)
    : undefined;

  const [scanQueue, setScanQueue] = useState<QueuedPOSScan[]>([]);
  const activeScan = scanQueue[0];
  const scanCode = activeScan?.code ?? "";
  const nextScanId = useRef(0);
  const [{ cart, sourceKind, notice }, setCheckout] = useState<POSCartState>({
    cart: [], sourceKind: "MOBILE_CAMERA", notice: "",
  });
  const setNotice = (notice: string) => setCheckout(current => ({ ...current, notice }));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("MADA");
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [pendingSales, setPendingSales] = useState<QueuedEmergencySale[]>([]);
  const [lastReceipt, setLastReceipt] = useState<{
    receipt: string;
    total: number;
    fiscalState: string;
  } | null>(null);
  const [saleRef, setSaleRef] = useState(newSaleRef);
  const [inlineCustomerView, setInlineCustomerView] = useState(false);
  const processedScanId = useRef<number | null>(null);
  const restoredScope = useRef("");

  const lookup = trpc.retailOperationalControls.closureAutomation.visual.lookupEmergencyBarcode.useQuery(
    {
      code: scanCode || "_",
      branchId: branchId || 1,
      cashDrawerRef: cashDrawerRef || "_",
    },
    {
      enabled: Boolean(!customerSaleRef && scanCode && branchId && cashDrawerRef),
      retry: 0,
    },
  );
  const postSale = trpc.retailOperationalControls.closureAutomation.visual.postEmergencySale.useMutation({
    // Let the local queue handle a failed connection instead of pausing a locked cart.
    networkMode: "always", retry: false,
  });
  const posting = useRef(false);
  const [isPosting, setIsPosting] = useState(false);
  const withPostingLock = async (submit: () => Promise<void>) => {
    // Guard the gap before React disables the controls, including camera callbacks.
    if (posting.current || scanQueue.length > 0) return;
    posting.current = true;
    setIsPosting(true);
    try {
      await submit();
    } finally {
      posting.current = false;
      setIsPosting(false);
    }
  };
  const tenantId = String((user as { tenantId?: string } | null)?.tenantId ?? "").trim();
  const userId = Number((user as { id?: number } | null)?.id ?? 0);
  const pendingSalesKey = useMemo(
    () => tenantId && userId > 0 && branchId && cashDrawerRef
      ? emergencySaleQueueKey({ tenantId, userId, branchId, cashDrawerRef })
      : null,
    [branchId, cashDrawerRef, tenantId, userId],
  );
  const recent = trpc.retailOperationalControls.closureAutomation.visual.recentEmergencySales.useQuery(
    {
      branchId: branchId || 1,
      cashDrawerRef: cashDrawerRef || "_",
      limit: 8,
    },
    {
      enabled: Boolean(!customerSaleRef && branchId && cashDrawerRef),
      retry: 1,
    },
  );

  const totals = useMemo(() => {
    const total = Math.round(
      cart.reduce((sum, line) => sum + line.sellPrice * line.quantity, 0) * 100,
    ) / 100;
    const vat = Math.round(
      cart.reduce((sum, line) => {
        const lineTotal = line.sellPrice * line.quantity;
        return sum + (line.vatRate > 0
          ? lineTotal - lineTotal / (1 + line.vatRate / 100)
          : 0);
      }, 0) * 100,
    ) / 100;
    return { total, vat };
  }, [cart]);

  useEffect(() => {
    if (!pendingSalesKey || customerSaleRef) return;
    setPendingSales(readEmergencySaleQueue(window.localStorage, pendingSalesKey));
  }, [customerSaleRef, pendingSalesKey]);

  useEffect(() => {
    if (customerSaleRef) return;
    const markOnline = () => setIsOnline(true);
    const markOffline = () => setIsOnline(false);
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, [customerSaleRef]);

  useEffect(() => {
    if (!branchId || !cashDrawerRef || customerSaleRef) return;
    const scopeKey = `${branchId}:${cashDrawerRef}`;
    if (restoredScope.current === scopeKey) return;
    restoredScope.current = scopeKey;

    const activeRef = safeRead<string>(activeCartKey(branchId, cashDrawerRef));
    if (!activeRef) return;
    const restored = safeRead<PersistedCart>(privateCartKey(activeRef));
    if (!restored || restored.version !== 1 || restored.saleRef !== activeRef) return;

    setSaleRef(restored.saleRef);
    setCheckout({
      cart: Array.isArray(restored.cart) ? restored.cart : [],
      sourceKind: restored.sourceKind ?? "MANUAL",
      notice: restored.cart?.length
        ? "استعد HRB السلة السابقة. سيعيد الخادم التحقق من السعر والمخزون عند الإتمام."
        : "",
    });
    setPaymentMethod(restored.paymentMethod ?? "MADA");
  }, [branchId, cashDrawerRef, customerSaleRef]);

  useEffect(() => {
    if (!branchId || !cashDrawerRef || customerSaleRef) return;

    const privateState: PersistedCart = {
      version: 1,
      saleRef,
      cart,
      paymentMethod,
      sourceKind,
      updatedAt: new Date().toISOString(),
    };
    const customerState: CustomerCartSnapshot = {
      version: 1,
      saleRef,
      cart: cart.map(line => ({
        name: line.name,
        quantity: line.quantity,
        sellPrice: line.sellPrice,
      })),
      total: totals.total,
      itemCount: cart.reduce((sum, line) => sum + line.quantity, 0),
      paymentMethod,
      updatedAt: new Date().toISOString(),
    };

    safeWrite(activeCartKey(branchId, cashDrawerRef), saleRef);
    safeWrite(privateCartKey(saleRef), privateState);
    safeWrite(customerCartKey(saleRef), customerState);

    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(channelName(saleRef));
      channel.postMessage(customerState);
      channel.close();
    }
  }, [branchId, cashDrawerRef, cart, customerSaleRef, paymentMethod, saleRef, sourceKind, totals.total]);

  const addMatch = (match: any, source: BarcodeSource) => {
    const item = {
      sector: match.sector,
      id: Number(match.id),
      sku_ref: String(match.sku_ref),
      barcode: match.barcode ? String(match.barcode) : null,
      name: String(match.name),
      quantityAvailable: Number(match.quantity ?? 0),
      sellPrice: Number(match.sell_price ?? 0),
      vatRate: Number(match.vat_rate ?? 0),
    };
    setCheckout(current => addPOSUnit(current, item, source));
  };

  useEffect(() => {
    if (!activeScan || lookup.isFetching || processedScanId.current === activeScan.id) return;
    if (lookup.data) {
      // Each scan attempt is processed once, even if the same code is scanned again.
      processedScanId.current = activeScan.id;
      if (lookup.data.state === "RESOLVED") {
        addMatch(lookup.data.matches[0], activeScan.source);
        setScanQueue(current => completePOSScan(current, activeScan.id));
      } else if (lookup.data.state === "NOT_FOUND") {
        setNotice(`لم يُعثر على الرمز ${scanCode} داخل مخزون هذه المؤسسة.`);
        setScanQueue(current => completePOSScan(current, activeScan.id));
      } else {
        // An ambiguous barcode blocks the FIFO until the cashier chooses or skips.
        setNotice(`الرمز ${scanCode} يطابق أكثر من سجل. اختر الصنف الصحيح أدناه.`);
      }
    } else if (lookup.error) {
      processedScanId.current = activeScan.id;
      setNotice("تعذر قراءة الصنف من الخادم. تحقق من الاتصال والصلاحية ثم أعد المسح.");
      setScanQueue(current => completePOSScan(current, activeScan.id));
    }
  }, [activeScan?.id, scanCode, lookup.data, lookup.error, lookup.isFetching]);

  const changeQuantity = (line: CartLine, delta: -1 | 1) => {
    setCheckout(current => {
      if (delta === 1) return addPOSUnit(current, line);
      return {
        ...current,
        notice: "",
        cart: current.cart.map(item =>
          item.sector === line.sector && item.id === line.id
            ? { ...item, quantity: Math.max(1, item.quantity - 1) }
            : item,
        ),
      };
    });
  };

  const openCustomerDisplay = () => {
    const url = `/retail/pos?customerDisplay=${encodeURIComponent(saleRef)}`;
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    if (!opened) setInlineCustomerView(true);
  };

  const queueCurrentSale = (completedSaleRef: string, occurredAt: string) => {
    if (!pendingSalesKey || !tenantId || !userId || !branchId || !cashDrawerRef || cart.length === 0) return false;
    const queuedAt = new Date().toISOString();
    const entry: QueuedEmergencySale = {
      version: 1,
      saleRef: completedSaleRef,
      tenantId,
      userId,
      branchId,
      warehouseId,
      cashDrawerRef,
      sourceKind,
      paymentMethod,
      lines: cart.map(line => ({ sector: line.sector, itemId: line.id, quantity: line.quantity })),
      occurredAt,
      queuedAt,
      attemptCount: 0,
      lastError: "SALE_CONFIRMATION_UNAVAILABLE",
    };
    try {
      const queued = enqueueEmergencySale(window.localStorage, entry);
      // A different pending cart with this reference must never replace the active cart.
      if (!queued.includes(entry)) return false;
      setPendingSales(queued);
    } catch {
      return false;
    }
    safeRemove(privateCartKey(completedSaleRef));
    safeRemove(customerCartKey(completedSaleRef));
    safeRemove(activeCartKey(branchId, cashDrawerRef));
    setCheckout({ cart: [], sourceKind: "MOBILE_CAMERA", notice: "" });
    setScanQueue([]);
    processedScanId.current = null;
    setSaleRef(newSaleRef());
    setLastReceipt(null);
    return true;
  };

  const syncPendingSales = () => withPostingLock(async () => {
    if (!pendingSalesKey || pendingSales.length === 0) return;
    if (!isOnline) {
      setNotice("لا توجد شبكة الآن. تبقى العمليات المؤقتة محفوظة على هذا الجهاز.");
      return;
    }
    const remaining: QueuedEmergencySale[] = [];
    let completed = 0;
    for (const queued of pendingSales) {
      try {
        await postSale.mutateAsync({
          saleRef: queued.saleRef,
          branchId: queued.branchId,
          warehouseId: queued.warehouseId,
          cashDrawerRef: queued.cashDrawerRef,
          sourceKind: queued.sourceKind,
          paymentMethod: queued.paymentMethod,
          occurredAt: queued.occurredAt,
          lines: queued.lines,
        });
        completed += 1;
      } catch (error: any) {
        remaining.push(queuedSaleForRetry(queued, String(error?.message ?? "SYNC_RETRY_REQUIRED")));
      }
    }
    try {
      replaceEmergencySaleQueue(window.localStorage, pendingSalesKey, remaining);
    } catch {
      setNotice("تعذّر تحديث قائمة المزامنة على الجهاز. راجع الإيصالات قبل إعادة المزامنة بنفس المراجع.");
      return;
    }
    setPendingSales(remaining);
    setNotice(completed > 0
      ? `تمت مزامنة ${completed} عملية مؤقتة. ${remaining.length ? `${remaining.length} تنتظر مراجعة أو اتصالاً لاحقاً.` : ""}`
      : "لم تُعتمد أي عملية مؤقتة بعد. تحقّق من الشبكة والصلاحية والمخزون ثم أعد المحاولة.");
    if (completed > 0) void recent.refetch();
  });

  const printLastReceipt = () => {
    if (!lastReceipt) return;
    const receiptWindow = window.open("", "_blank", "width=420,height=640");
    if (!receiptWindow) {
      setNotice("تعذر فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة لـHRB ثم أعد المحاولة.");
      return;
    }
    receiptWindow.opener = null;
    const safeReceipt = lastReceipt.receipt.replace(/[^a-zA-Z0-9-]/g, "");
    const safeTotal = Number.isFinite(lastReceipt.total) ? lastReceipt.total.toFixed(2) : "0.00";
    receiptWindow.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>إيصال HRB ${safeReceipt}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:22px;color:#111}h1{font-size:20px;margin:0 0 12px}.line{border-top:1px dashed #555;margin:14px 0}.total{font-size:24px;font-weight:700}p{line-height:1.7;margin:6px 0}@media print{body{padding:0}}</style></head><body><h1>HRB — إيصال تشغيلي</h1><p>رقم الإيصال: <strong>${safeReceipt}</strong></p><p>الوقت: ${new Date().toLocaleString("ar-SA")}</p><div class="line"></div><p class="total">الإجمالي: ${safeTotal} ر.س</p><p>الحالة: بيع مثبت ومخزون محدث.</p><p>هذا إيصال تشغيلي؛ الفاتورة الضريبية تصدر من المسار المعتمد فقط.</p></body></html>`);
    receiptWindow.document.close();
    receiptWindow.focus();
    receiptWindow.print();
  };

  const completeSale = () => withPostingLock(async () => {
    if (!branchId || !cashDrawerRef || cart.length === 0) return;
    setNotice("");
    const completedSaleRef = saleRef;
    const occurredAt = new Date().toISOString();
    try {
      const result: any = await postSale.mutateAsync({
        saleRef: completedSaleRef,
        occurredAt,
        branchId,
        warehouseId,
        cashDrawerRef,
        sourceKind,
        paymentMethod,
        lines: cart.map(line => ({
          sector: line.sector,
          itemId: line.id,
          quantity: line.quantity,
        })),
      });

      setLastReceipt({
        receipt: String(result.receipt_number),
        total: Number(result.total),
        fiscalState: String(result.fiscalState),
      });

      safeRemove(privateCartKey(completedSaleRef));
      safeRemove(customerCartKey(completedSaleRef));
      safeRemove(activeCartKey(branchId, cashDrawerRef));

      const nextRef = newSaleRef();
      setCheckout({ cart: [], sourceKind: "MOBILE_CAMERA", notice: "" });
      setScanQueue([]);
      processedScanId.current = null;
      setSaleRef(nextRef);
      setInlineCustomerView(false);
      setNotice(
        result.replayed
          ? "استعاد HRB نفس العملية دون خصم المخزون مرة أخرى."
          : "تم البيع وخصم المخزون وتسجيل الحركة في عملية واحدة.",
      );
      void recent.refetch();
    } catch (error: any) {
      if (error?.message?.includes("INSUFFICIENT_STOCK")) {
        setNotice("تغيّر المخزون قبل الإتمام والكمية لم تعد كافية. أعد مسح الصنف.");
        return;
      }
      if (error?.data?.code === "CONFLICT" || error?.data?.httpStatus === 409) {
        setNotice("تعارض مرجع البيع مع عملية سابقة. احتفظنا بالسلة والمرجع. راجع إيصالات الصندوق قبل المتابعة.");
        void recent.refetch();
        return;
      }
      if (error?.data?.code) {
        setNotice("تعذّر تأكيد البيع. راجع السلة والصلاحيات ثم أعد المحاولة بنفس المرجع.");
        return;
      }
      const queued = queueCurrentSale(completedSaleRef, occurredAt);
      setNotice(queued
        ? "حُفظت العملية مؤقتاً على هذا الجهاز. لم يصل تأكيد البيع. استخدم «مزامنة العمليات المؤقتة» للتحقق بنفس المرجع دون تكرار الخصم."
        : "لم يصل تأكيد البيع وتعذّر حفظه في قائمة المزامنة. أبقِ السلة مفتوحة وراجع الإيصالات قبل المحاولة بنفس المرجع.");
    }
  });

  if (customerSaleRef) return <CustomerCartMirror saleRef={customerSaleRef} />;

  if (workspace.isLoading) {
    return (
      <section className="mx-auto max-w-6xl p-4" dir="rtl">
        <p className="text-sm text-slate-500">جارٍ التحقق من نقطة البيع…</p>
      </section>
    );
  }

  if (!cashierScope) {
    return (
      <section className="mx-auto max-w-3xl p-4" dir="rtl">
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
          <h1 className="text-xl font-black text-amber-950">نقطة البيع تحتاج نطاق كاشير</h1>
          <p className="mt-2 text-sm leading-6 text-amber-900">
            يفتح HRB هذه الشاشة فقط لمستخدم مرتبط بفرع وصندوق فعالين. لا ينشئ صندوقاً افتراضياً ولا يخمن الفرع.
          </p>
        </div>
      </section>
    );
  }

  const ambiguous = activeScan && processedScanId.current === activeScan.id && lookup.data?.state === "AMBIGUOUS"
    ? lookup.data.matches
    : [];

  return (
    <section className="mx-auto max-w-6xl p-4" dir="rtl">
      <div className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm">
        <header className="bg-emerald-950 p-5 text-white md:flex md:items-center md:justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-200">نقطة بيع HRB بالجوال</p>
            <h1 className="mt-1 text-2xl font-black">الجوال بديل تشغيلي لنقطة البيع</h1>
            <p className="mt-2 text-xs leading-5 text-emerald-100">
              فرع {branchId} · صندوق {cashDrawerRef} · السلة تستمر بعد تحديث الصفحة
            </p>
            <p className="mt-2 max-w-2xl rounded-xl bg-white/10 px-3 py-2 text-xs leading-5 text-emerald-50">
              عند تعطل الكمبيوتر: استخدم كاميرا الجوال لمسح الباركود. القارئ السلكي يحتاج كمبيوترًا بديلاً أو اتصالاً تم اختباره، والطباعة لا تبدأ إلا بعد ظهور رقم الإيصال.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-0">
            <div className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${isOnline ? "bg-emerald-400/15 text-emerald-100" : "bg-amber-300/15 text-amber-100"}`}>
              {isOnline ? <Wifi className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
              {isOnline ? "متصل" : "طوارئ دون اتصال"}
            </div>
            <button
              type="button"
              onClick={openCustomerDisplay}
              className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-black text-emerald-950"
            >
              <ExternalLink className="h-4 w-4" />
              شاشة العميل
            </button>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs font-bold">
              <Wifi className="h-4 w-4" />
              المخزون يثبت عند الإتمام
            </div>
          </div>
        </header>

        <fieldset disabled={isPosting} aria-busy={isPosting} className="grid min-w-0 gap-5 p-4 md:p-5 lg:grid-cols-[.9fr_1.1fr]">
          <div className="space-y-4">
            <BarcodeScanner
              onScan={(code, source) => {
                if (posting.current) return;
                if (scanQueue.length >= MAX_PENDING_POS_SCANS) {
                  setNotice("قائمة مسح الأصناف ممتلئة. انتظر اكتمال المطابقة ثم أعد المسح.");
                  return;
                }
                // A new physical scan is a new attempt; do not use the code as its identity.
                const attempt: QueuedPOSScan = { id: ++nextScanId.current, code, source };
                setScanQueue(current => enqueuePOSScan(current, attempt));
                setNotice("جارٍ مطابقة الصنف…");
              }}
              label="تعرف على الصنف"
              placeholder="باركود أو رمز الصنف أو قارئ سلكي أو لاسلكي"
            />

            {activeScan ? (
              <p className="text-sm font-bold text-slate-500" role="status">
                {lookup.isFetching ? "جارٍ قراءة الصنف…" : "جارٍ التحقق من نتيجة المسح…"}
                {" "}({scanQueue.length} رمز في قائمة المسح)
              </p>
            ) : null}

            {ambiguous.length ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-black text-amber-950">اختر المطابقة الصحيحة</p>
                <div className="mt-2 space-y-2">
                  {ambiguous.map((match: any) => (
                    <button
                      type="button"
                      key={`${match.sector}:${match.id}`}
                      onClick={() => {
                        if (!activeScan) return;
                        addMatch(match, activeScan.source);
                        setScanQueue(current => completePOSScan(current, activeScan.id));
                      }}
                      className="block w-full rounded-xl bg-white p-3 text-right text-sm shadow-sm"
                    >
                      <span className="font-black">{match.name}</span>
                      <span className="mr-2 text-xs text-slate-500">
                        {sectorLabel(String(match.sector))} · رمز الصنف: {match.sku_ref}
                      </span>
                    </button>
                  ))}
                </div>
                {activeScan ? (
                  <button type="button" onClick={() => {
                    setNotice("تم تجاوز الباركود غير المحدد، دون إضافة صنف.");
                    setScanQueue(current => completePOSScan(current, activeScan.id));
                  }} className="mt-2 rounded-lg border border-amber-500 px-3 py-2 text-xs font-bold text-amber-950">
                    تجاوز هذا الرمز
                  </button>
                ) : null}
              </div>
            ) : null}

            {notice ? (
              <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                {notice}
              </p>
            ) : null}

            {lastReceipt ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="font-black">إيصال تشغيلي {lastReceipt.receipt}</p>
                </div>
                <p className="mt-2 text-2xl font-black text-emerald-950">
                  {lastReceipt.total.toFixed(2)} ر.س
                </p>
                <p className="mt-1 text-xs leading-5 text-emerald-800">
                  البيع وحركة المخزون مثبتان. الفاتورة الضريبية النظامية تبقى في مسار الفوترة المعتمد ولا تُفترض تلقائياً من هذا الإيصال.
                </p>
                <button
                  type="button"
                  onClick={printLastReceipt}
                  className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-800 px-3 text-xs font-black text-white"
                >
                  <Printer className="h-4 w-4" />
                  طباعة الإيصال التشغيلي
                </button>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5" />
                <h2 className="font-black">السلة الموحدة</h2>
              </div>
              <span className="text-xs font-bold text-slate-500">
                {cart.reduce((sum, line) => sum + line.quantity, 0)} قطعة
              </span>
            </div>

            {cart.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                امسح أول باركود لبدء البيع.
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {cart.map(line => (
                  <div key={`${line.sector}:${line.id}`} className="rounded-xl bg-white p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{line.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          رمز الصنف: {line.sku_ref} · {line.sellPrice.toFixed(2)} ر.س
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCheckout(current => ({
                          ...current,
                          notice: "",
                          cart: current.cart.filter(item => !(item.sector === line.sector && item.id === line.id)),
                        }))}
                        className="rounded-lg p-2 text-red-600"
                        aria-label={`حذف ${line.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => changeQuantity(line, -1)} className="rounded-lg border p-2" aria-label="إنقاص الكمية">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-8 text-center font-black">{line.quantity}</span>
                        <button type="button" onClick={() => changeQuantity(line, 1)} className="rounded-lg border p-2" aria-label="زيادة الكمية">
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="font-black">{(line.sellPrice * line.quantity).toFixed(2)} ر.س</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 border-t border-slate-200 pt-4">
              <div className="flex justify-between text-sm">
                <span>الضريبة ضمن السعر</span>
                <span>{totals.vat.toFixed(2)} ر.س</span>
              </div>
              <div className="mt-2 flex justify-between text-xl font-black">
                <span>الإجمالي</span>
                <span>{totals.total.toFixed(2)} ر.س</span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {(["MADA", "CASH", "CARD", "OTHER"] as const).map(method => (
                <button
                  type="button"
                  key={method}
                  onClick={() => setPaymentMethod(method)}
                  className={`min-h-10 rounded-xl text-xs font-bold ${paymentMethod === method ? "bg-slate-950 text-white" : "border border-slate-200 bg-white"}`}
                >
                  {paymentMethodLabel(method)}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isPosting || cart.length === 0 || scanQueue.length > 0}
              onClick={() => void completeSale()}
              className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 text-base font-black text-white disabled:opacity-50"
            >
              <ReceiptText className="h-5 w-5" />
              {isPosting ? "انتظر تأكيد الخادم قبل المسح…" : "إتمام البيع وخصم المخزون"}
            </button>

            <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              لا تعتبر العملية مكتملة إلا بعد ظهور رقم الإيصال. قد ينقطع الاتصال بعد خصم المخزون. زامن العملية المحفوظة بنفس المرجع قبل تسجيل بيع جديد للأصناف نفسها.
            </div>

            {pendingSales.length > 0 ? (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
                <p className="font-black">{pendingSales.length} عملية مؤقتة تنتظر المزامنة</p>
                <p className="mt-1 text-xs leading-5">لا تظهر هذه العمليات كبيع مثبت ولا تُطبع كفاتورة نظامية حتى يعيد الخادم التحقق منها.</p>
                <button
                  type="button"
                  disabled={!isOnline || isPosting || scanQueue.length > 0}
                  onClick={() => void syncPendingSales()}
                  className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-3 text-xs font-black text-white disabled:opacity-50"
                >
                  <RefreshCw className={isPosting ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                  مزامنة العمليات المؤقتة
                </button>
              </div>
            ) : null}
          </div>
        </fieldset>
      </div>

      {inlineCustomerView ? (
        <div className="mt-5 overflow-hidden rounded-3xl border border-slate-200">
          <CustomerCartMirror saleRef={saleRef} />
        </div>
      ) : null}

      {((recent.data ?? []) as any[]).length > 0 ? (
        <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-4 md:p-5" dir="rtl">
          <h3 className="text-sm font-black">آخر عمليات هذا الصندوق</h3>
          <div className="mt-2 grid gap-2 md:grid-cols-4">
            {((recent.data ?? []) as any[]).slice(0, 8).map((sale: any) => (
              <div key={sale.sale_id} className="rounded-xl border border-slate-100 p-3">
                <p className="text-xs font-bold text-slate-500">{sale.receipt_number}</p>
                <p className="mt-1 font-black">{Number(sale.total).toFixed(2)} ر.س</p>
                <p className="mt-1 text-[11px] text-slate-500">{paymentMethodLabel(String(sale.payment_method))}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
