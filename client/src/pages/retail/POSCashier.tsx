import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Minus, Plus, ReceiptText, ShoppingCart, Trash2, Wifi } from "lucide-react";
import BarcodeScanner from "@/components/BarcodeScanner";
import { trpc } from "@/lib/trpc";
import RetailOperationsPage from "./RetailOperationsPage";

type CartLine = {
  sector: "inventory" | "grocery" | "spare_parts";
  id: number;
  sku_ref: string;
  barcode: string | null;
  name: string;
  quantityAvailable: number;
  sellPrice: number;
  vatRate: number;
  quantity: number;
};

function newSaleRef() {
  const uuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `mobile-${uuid}`;
}

function EmergencyMobilePOS() {
  const workspace = trpc.retailOperationalControls.myWorkspace.useQuery();
  const cashierScope = (workspace.data ?? []).find((scope: any) => scope.role_key === "CASHIER_BUYER");
  const branchId = Number(cashierScope?.branch_id ?? 0);
  const cashDrawerRef = String(cashierScope?.cash_drawer_ref ?? "");
  const warehouseId = cashierScope?.warehouse_id ? Number(cashierScope.warehouse_id) : undefined;
  const [scanCode, setScanCode] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "MADA" | "CARD" | "OTHER">("MADA");
  const [notice, setNotice] = useState("");
  const [lastReceipt, setLastReceipt] = useState<{ receipt: string; total: number; fiscalState: string } | null>(null);
  const saleRef = useRef(newSaleRef());
  const processedCode = useRef("");

  const lookup = trpc.retailOperationalControls.closureAutomation.visual.lookupEmergencyBarcode.useQuery(
    { code: scanCode || "_", branchId: branchId || 1, cashDrawerRef: cashDrawerRef || "_" },
    { enabled: Boolean(scanCode && branchId && cashDrawerRef), retry: 0 },
  );
  const postSale = trpc.retailOperationalControls.closureAutomation.visual.postEmergencySale.useMutation();
  const recent = trpc.retailOperationalControls.closureAutomation.visual.recentEmergencySales.useQuery(
    { branchId: branchId || 1, cashDrawerRef: cashDrawerRef || "_", limit: 8 },
    { enabled: Boolean(branchId && cashDrawerRef), retry: 1 },
  );

  const addMatch = (match: any) => {
    const available = Number(match.quantity ?? 0);
    if (available <= 0) {
      setNotice(`الصنف ${match.name} غير متاح في المخزون.`);
      return;
    }
    setCart(current => {
      const index = current.findIndex(line => line.sector === match.sector && line.id === Number(match.id));
      if (index < 0) return [...current, { sector: match.sector, id: Number(match.id), sku_ref: String(match.sku_ref), barcode: match.barcode ? String(match.barcode) : null, name: String(match.name), quantityAvailable: available, sellPrice: Number(match.sell_price ?? 0), vatRate: Number(match.vat_rate ?? 0), quantity: 1 }];
      const copy = [...current]; const line = copy[index]!;
      copy[index] = { ...line, quantity: Math.min(line.quantity + 1, available) };
      return copy;
    });
    setNotice(`أضيف: ${match.name}`);
  };

  useEffect(() => {
    if (!scanCode || lookup.isFetching || processedCode.current === scanCode) return;
    if (lookup.data) {
      processedCode.current = scanCode;
      if (lookup.data.state === "RESOLVED") addMatch(lookup.data.matches[0]);
      else if (lookup.data.state === "NOT_FOUND") setNotice(`لم يُعثر على باركود ${scanCode} داخل مخزون هذه المؤسسة.`);
      else setNotice(`الرمز ${scanCode} يطابق أكثر من سجل. اختر الصنف الصحيح أدناه.`);
    } else if (lookup.error) {
      processedCode.current = scanCode;
      setNotice("تعذر قراءة الصنف من الخادم. تحقق من الإنترنت والصلاحية ثم أعد المسح.");
    }
  }, [scanCode, lookup.data, lookup.error, lookup.isFetching]);

  const totals = useMemo(() => {
    const total = Math.round(cart.reduce((sum, line) => sum + line.sellPrice * line.quantity, 0) * 100) / 100;
    const vat = Math.round(cart.reduce((sum, line) => {
      const lineTotal = line.sellPrice * line.quantity;
      return sum + (line.vatRate > 0 ? lineTotal - lineTotal / (1 + line.vatRate / 100) : 0);
    }, 0) * 100) / 100;
    return { total, vat };
  }, [cart]);

  const changeQuantity = (line: CartLine, delta: number) => {
    setCart(current => current.map(item => item.sector === line.sector && item.id === line.id ? { ...item, quantity: Math.max(1, Math.min(item.quantity + delta, item.quantityAvailable)) } : item));
  };

  const completeSale = async () => {
    if (!branchId || !cashDrawerRef || cart.length === 0) return;
    setNotice("");
    try {
      const result: any = await postSale.mutateAsync({
        saleRef: saleRef.current,
        branchId,
        warehouseId,
        cashDrawerRef,
        sourceKind: "MOBILE_CAMERA",
        paymentMethod,
        lines: cart.map(line => ({ sector: line.sector, itemId: line.id, quantity: line.quantity })),
      });
      setLastReceipt({ receipt: String(result.receipt_number), total: Number(result.total), fiscalState: String(result.fiscalState) });
      setCart([]);
      setScanCode("");
      processedCode.current = "";
      saleRef.current = newSaleRef();
      setNotice(result.replayed ? "تم استرجاع نفس العملية دون خصم المخزون مرة أخرى." : "تم البيع وخصم المخزون وتسجيل الحركة في عملية واحدة.");
      void recent.refetch();
    } catch (error: any) {
      setNotice(error?.message?.includes("INSUFFICIENT_STOCK") ? "تغيّر المخزون قبل الإتمام والكمية لم تعد كافية. أعد مسح الصنف." : "لم يكتمل البيع، ولم تُعتمد العملية. تحقق من الاتصال ثم أعد المحاولة؛ نفس مرجع العملية يمنع الخصم المكرر.");
    }
  };

  if (workspace.isLoading) return <section className="mx-auto max-w-6xl p-4" dir="rtl"><p className="text-sm text-slate-500">جارٍ التحقق من صندوق الكاشير…</p></section>;
  if (!cashierScope) return null;

  const ambiguous = lookup.data?.state === "AMBIGUOUS" ? lookup.data.matches : [];
  return <section className="mx-auto max-w-6xl p-4 pb-0" dir="rtl">
    <div className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm">
      <header className="bg-emerald-950 p-5 text-white md:flex md:items-center md:justify-between">
        <div><p className="text-xs font-bold text-emerald-200">HRB Pocket POS · تشغيل الطوارئ</p><h1 className="mt-1 text-2xl font-black">بيع من الجوال بدون كمبيوتر</h1><p className="mt-2 text-xs leading-5 text-emerald-100">فرع {branchId} · صندوق {cashDrawerRef} · يحتاج إنترنت وقت إتمام العملية</p></div>
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-xs font-bold md:mt-0"><Wifi className="h-4 w-4" />المخزون يُخصم من قاعدة HRB مباشرة</div>
      </header>

      <div className="grid gap-5 p-4 md:p-5 lg:grid-cols-[.9fr_1.1fr]">
        <div className="space-y-4">
          <BarcodeScanner onScan={code => { processedCode.current = ""; setScanCode(code); setNotice("جارٍ مطابقة الصنف…"); }} label="امسح باركود السلعة" placeholder="باركود / SKU / قارئ Bluetooth" />
          {lookup.isFetching ? <p className="text-sm font-bold text-slate-500">جارٍ قراءة الصنف…</p> : null}
          {ambiguous.length ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-black text-amber-950">اختر المطابقة الصحيحة</p><div className="mt-2 space-y-2">{ambiguous.map((match: any) => <button type="button" key={`${match.sector}:${match.id}`} onClick={() => { addMatch(match); setScanCode(""); }} className="block w-full rounded-xl bg-white p-3 text-right text-sm shadow-sm"><span className="font-black">{match.name}</span><span className="mr-2 text-xs text-slate-500">{match.sector} · {match.sku_ref}</span></button>)}</div></div> : null}
          {notice ? <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">{notice}</p> : null}
          {lastReceipt ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><div className="flex items-center gap-2 text-emerald-800"><CheckCircle2 className="h-5 w-5" /><p className="font-black">إيصال تشغيلي {lastReceipt.receipt}</p></div><p className="mt-2 text-2xl font-black text-emerald-950">{lastReceipt.total.toFixed(2)} ر.س</p><p className="mt-1 text-xs leading-5 text-emerald-800">هذا إثبات بيع وتشغيل مخزون. إصدار الفاتورة الضريبية النظامية يبقى في مسار الفوترة المعتمد ولا يُفترض تلقائياً من إيصال الطوارئ.</p></div> : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between"><div className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" /><h2 className="font-black">السلة</h2></div><span className="text-xs font-bold text-slate-500">{cart.reduce((sum,line)=>sum+line.quantity,0)} قطعة</span></div>
          {cart.length === 0 ? <div className="py-12 text-center text-sm text-slate-500">امسح أول باركود لبدء البيع.</div> : <div className="mt-3 space-y-2">{cart.map(line => <div key={`${line.sector}:${line.id}`} className="rounded-xl bg-white p-3 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="font-bold text-slate-900">{line.name}</p><p className="mt-1 text-xs text-slate-500">{line.sku_ref} · {line.sellPrice.toFixed(2)} ر.س</p></div><button type="button" onClick={() => setCart(current => current.filter(item => !(item.sector === line.sector && item.id === line.id)))} className="rounded-lg p-2 text-red-600"><Trash2 className="h-4 w-4" /></button></div><div className="mt-3 flex items-center justify-between"><div className="flex items-center gap-2"><button type="button" onClick={() => changeQuantity(line,-1)} className="rounded-lg border p-2"><Minus className="h-4 w-4" /></button><span className="min-w-8 text-center font-black">{line.quantity}</span><button type="button" onClick={() => changeQuantity(line,1)} className="rounded-lg border p-2"><Plus className="h-4 w-4" /></button></div><p className="font-black">{(line.sellPrice*line.quantity).toFixed(2)} ر.س</p></div></div>)}</div>}

          <div className="mt-4 border-t border-slate-200 pt-4"><div className="flex justify-between text-sm"><span>الضريبة ضمن السعر</span><span>{totals.vat.toFixed(2)} ر.س</span></div><div className="mt-2 flex justify-between text-xl font-black"><span>الإجمالي</span><span>{totals.total.toFixed(2)} ر.س</span></div></div>
          <div className="mt-4 grid grid-cols-4 gap-2">{(["MADA","CASH","CARD","OTHER"] as const).map(method => <button type="button" key={method} onClick={() => setPaymentMethod(method)} className={`min-h-10 rounded-xl text-xs font-bold ${paymentMethod===method?"bg-slate-950 text-white":"border border-slate-200 bg-white"}`}>{method === "MADA" ? "مدى" : method === "CASH" ? "نقدي" : method === "CARD" ? "بطاقة" : "أخرى"}</button>)}</div>
          <button type="button" disabled={postSale.isPending || cart.length === 0} onClick={() => void completeSale()} className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 text-base font-black text-white disabled:opacity-50"><ReceiptText className="h-5 w-5" />{postSale.isPending ? "جارٍ التثبيت…" : "إتمام البيع وخصم المخزون"}</button>
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />لا تعتبر العملية مكتملة إلا بعد ظهور رقم الإيصال. إذا انقطع الإنترنت قبل ذلك، أعد المحاولة بنفس السلة؛ الخادم يمنع الخصم المكرر.</div>
        </div>
      </div>

      {(recent.data?.length ?? 0) > 0 ? <div className="border-t border-slate-100 p-4 md:p-5"><h3 className="text-sm font-black">آخر عمليات هذا الصندوق</h3><div className="mt-2 grid gap-2 md:grid-cols-4">{recent.data?.slice(0,8).map((sale:any)=><div key={sale.sale_id} className="rounded-xl border border-slate-100 p-3 text-xs"><p className="font-black">{sale.receipt_number}</p><p className="mt-1 text-slate-500">{sale.payment_method} · {Number(sale.total).toFixed(2)} ر.س</p></div>)}</div></div> : null}
    </div>
  </section>;
}

export default function POSCashier() {
  return <><EmergencyMobilePOS /><RetailOperationsPage /></>;
}
