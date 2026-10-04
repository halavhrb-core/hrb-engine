import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardList, PackageCheck, Plus, RefreshCw, Truck, Warehouse } from "lucide-react";
import { trpc } from "@/lib/trpc";

const statusLabel: Record<string, string> = {
  draft: "مسودة",
  approved: "معتمد",
  partially_received: "مستلم جزئياً",
  received: "مستلم",
  cancelled: "ملغي",
};

export default function PurchaseOrders() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const modules = trpc.modules.current.useQuery();
  const readiness = trpc.purchasing.readiness.useQuery();
  const suppliers = trpc.purchasing.listSuppliers.useQuery();
  const warehouses = trpc.inventory.listWarehouses.useQuery();
  const items = trpc.inventory.listItems.useQuery({ search: "", limit: 200, lowStock: false });
  const orders = trpc.purchasing.listOrders.useQuery({ limit: 100 });
  const isAdmin = modules.data?.access.role === "admin";

  const [supplierName, setSupplierName] = useState("");
  const [supplierTax, setSupplierTax] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("0");
  const [vatRate, setVatRate] = useState("15");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const createSupplier = trpc.purchasing.createSupplier.useMutation({
    onSuccess: async () => {
      setSupplierName("");
      setSupplierTax("");
      await utils.purchasing.listSuppliers.invalidate();
      setNotice("تم حفظ المورد داخل المؤسسة.");
    },
  });
  const createOrder = trpc.purchasing.createOrder.useMutation({
    onSuccess: async result => {
      await utils.purchasing.listOrders.invalidate();
      setNotice(`تم إنشاء أمر الشراء ${result.orderNumber} كمسودة.`);
      setItemId("");
      setQuantity("1");
      setUnitCost("0");
      setNotes("");
    },
  });
  const approve = trpc.purchasing.approveOrder.useMutation({
    onSuccess: async () => {
      await utils.purchasing.listOrders.invalidate();
      setNotice("تم اعتماد أمر الشراء. يمكن استلامه الآن.");
    },
  });
  const receive = trpc.purchasing.receiveOrder.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.purchasing.listOrders.invalidate(),
        utils.inventory.listItems.invalidate(),
        utils.inventory.getStats.invalidate(),
      ]);
      setNotice("تم الاستلام وتحديث كميات المخزون فعلياً.");
    },
  });
  const cancel = trpc.purchasing.cancelOrder.useMutation({
    onSuccess: async () => {
      await utils.purchasing.listOrders.invalidate();
      setNotice("تم إلغاء أمر الشراء.");
    },
  });

  const inventoryItems = (items.data ?? []) as Array<{
    id: number;
    sku: string | null;
    name: string;
    quantity: number | string | null;
  }>;
  const selectedItem = useMemo(
    () => inventoryItems.find(item => String(item.id) === itemId),
    [inventoryItems, itemId],
  );

  const missingTables = readiness.data
    ? (["suppliers", "orders", "lines", "inventory", "warehouses"] as const)
        .filter(key => readiness.data?.[key] !== true)
    : [];

  const loading = readiness.isLoading || suppliers.isLoading || warehouses.isLoading || items.isLoading || orders.isLoading;
  const failed = readiness.isError || suppliers.isError || warehouses.isError || items.isError || orders.isError;

  if (loading) {
    return <main className="p-6" dir="rtl"><p>جارٍ تحميل محرك المشتريات…</p></main>;
  }

  if (failed || !readiness.data || (missingTables?.length ?? 0) > 0) {
    return (
      <main className="mx-auto max-w-4xl p-6" dir="rtl">
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <h1 className="font-black text-red-950">محرك المشتريات يحتاج فحص المنصة</h1>
          <p className="mt-2 text-sm text-red-800">لم يتم عرض نموذج فارغ. أحد عقود قاعدة البيانات المطلوبة غير متاح.</p>
          <button type="button" onClick={() => void readiness.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">إعادة الفحص</button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
      <header className="rounded-3xl bg-slate-950 p-6 text-white">
        <div className="flex items-center gap-3">
          <Truck className="h-7 w-7 text-blue-300" />
          <div>
            <p className="text-xs font-bold text-blue-300">محرك شراء المصنع</p>
            <h1 className="mt-1 text-2xl font-black">الموردون وأوامر الشراء والاستلام</h1>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-200">
          هذا المسار خاص بالمصنع. أمر الشراء يبدأ مسودة، ثم يعتمد، وعند الاستلام يحدّث مخزون المؤسسة ويكتب حركة شراء موثقة.
        </p>
      </header>

      {notice && <section className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{notice}</section>}

      {(warehouses.data?.length ?? 0) === 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-black text-amber-950">أكمل مستودع المصنع أولاً</h2>
          <p className="mt-2 text-sm text-amber-900">أمر الشراء يحتاج مستودع استلام مرتبط بالمؤسسة.</p>
          <button type="button" onClick={() => navigate("/locations/warehouses")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح إعداد المستودعات</button>
        </section>
      ) : null}

      {(items.data?.length ?? 0) === 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-black text-amber-950">أدخل مواد المصنع</h2>
          <p className="mt-2 text-sm text-amber-900">لا يمكن إنشاء بند شراء غير معروف للمخزون.</p>
          <button type="button" onClick={() => navigate("/inventory")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح المواد والمخزون</button>
        </section>
      ) : null}

      {isAdmin && (
        <section className="grid gap-5 lg:grid-cols-2">
          <form
            className="space-y-3 rounded-2xl border bg-card p-5"
            onSubmit={event => {
              event.preventDefault();
              createSupplier.mutate({
                name: supplierName.trim(),
                taxNumber: supplierTax.trim() || undefined,
              });
            }}
          >
            <div className="flex items-center gap-2"><Plus className="h-5 w-5 text-blue-600" /><h2 className="font-black">إضافة مورد</h2></div>
            <input required minLength={2} value={supplierName} onChange={e => setSupplierName(e.target.value)} placeholder="اسم المورد" className="min-h-11 w-full rounded-xl border px-3" />
            <input value={supplierTax} onChange={e => setSupplierTax(e.target.value)} placeholder="الرقم الضريبي — اختياري" className="min-h-11 w-full rounded-xl border px-3" />
            <button disabled={createSupplier.isPending || !supplierName.trim()} className="min-h-11 w-full rounded-xl bg-blue-700 px-4 font-bold text-white disabled:opacity-50">
              {createSupplier.isPending ? "جارٍ الحفظ…" : "حفظ المورد"}
            </button>
            {createSupplier.error && <p className="text-sm text-red-700">{createSupplier.error.message}</p>}
          </form>

          <form
            className="space-y-3 rounded-2xl border bg-card p-5"
            onSubmit={event => {
              event.preventDefault();
              if (!supplierId || !warehouseId || !itemId) return;
              createOrder.mutate({
                supplierId: Number(supplierId),
                warehouseId: Number(warehouseId),
                notes: notes.trim() || undefined,
                lines: [{
                  itemId: Number(itemId),
                  quantity: Number(quantity),
                  unitCost: Number(unitCost),
                  vatRate: Number(vatRate),
                }],
              });
            }}
          >
            <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-blue-600" /><h2 className="font-black">إنشاء أمر شراء</h2></div>
            <select required value={supplierId} onChange={e => setSupplierId(e.target.value)} className="min-h-11 w-full rounded-xl border px-3">
              <option value="">اختر المورد</option>
              {(suppliers.data ?? []).map((supplier: any) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
            <select required value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className="min-h-11 w-full rounded-xl border px-3">
              <option value="">اختر مستودع الاستلام</option>
              {(warehouses.data ?? []).map((warehouse: any) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
            <select required value={itemId} onChange={e => setItemId(e.target.value)} className="min-h-11 w-full rounded-xl border px-3">
              <option value="">اختر المادة</option>
              {(items.data ?? []).map((item: any) => <option key={item.id} value={item.id}>{item.sku} — {item.name}</option>)}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" min="0.001" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="الكمية" className="min-h-11 rounded-xl border px-3" />
              <input type="number" min="0" step="0.01" value={unitCost} onChange={e => setUnitCost(e.target.value)} placeholder="تكلفة الوحدة" className="min-h-11 rounded-xl border px-3" />
              <input type="number" min="0" max="100" step="0.01" value={vatRate} onChange={e => setVatRate(e.target.value)} placeholder="الضريبة %" className="min-h-11 rounded-xl border px-3" />
            </div>
            {selectedItem ? <p className="text-xs text-muted-foreground">المادة: {selectedItem.name} · الرصيد الحالي: {selectedItem.quantity ?? 0}</p> : null}
            <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="ملاحظات الشراء" className="min-h-20 w-full rounded-xl border p-3" />
            <button
              disabled={createOrder.isPending || !supplierId || !warehouseId || !itemId || Number(quantity) <= 0}
              className="min-h-11 w-full rounded-xl bg-blue-700 px-4 font-bold text-white disabled:opacity-50"
            >
              {createOrder.isPending ? "جارٍ الإنشاء…" : "إنشاء أمر الشراء"}
            </button>
            {createOrder.error && <p className="text-sm text-red-700">{createOrder.error.message}</p>}
          </form>
        </section>
      )}

      <section className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-black">أوامر الشراء</h2>
            <p className="mt-1 text-xs text-muted-foreground">لا يوجد دفع بنكي تلقائي في هذه الصفحة.</p>
          </div>
          <button type="button" onClick={() => void orders.refetch()} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold"><RefreshCw className="h-4 w-4" />تحديث</button>
        </div>

        {(orders.data?.length ?? 0) === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed p-5">
            <p className="font-bold">لا يوجد أمر شراء بعد</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isAdmin ? "استخدم نموذج أمر الشراء أعلاه؛ لن تعرض HRB طلبات افتراضية." : "اطلب من مدير المؤسسة إنشاء أول أمر شراء."}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {(orders.data ?? []).map((order: any) => (
              <article key={order.id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-black">{order.orderNumber}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{order.supplierName ?? "مورد غير محدد"} · {order.warehouseName ?? "مستودع غير محدد"} · {order.lineCount} بنود</p>
                  </div>
                  <span className="rounded-full border px-2.5 py-1 text-xs font-bold">{statusLabel[order.status] ?? order.status}</span>
                </div>
                <p className="mt-3 text-sm">الإجمالي: {Number(order.grandTotal ?? 0).toLocaleString("ar-SA")} ر.س</p>
                {isAdmin && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {order.status === "draft" && <button type="button" disabled={approve.isPending} onClick={() => approve.mutate({ id: Number(order.id) })} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">اعتماد</button>}
                    {(order.status === "approved" || order.status === "partially_received") && <button type="button" disabled={receive.isPending} onClick={() => receive.mutate({ id: Number(order.id) })} className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white"><PackageCheck className="h-4 w-4" />استلام وتحديث المخزون</button>}
                    {["draft","approved"].includes(order.status) && <button type="button" disabled={cancel.isPending} onClick={() => cancel.mutate({ id: Number(order.id) })} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">إلغاء</button>}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {!isAdmin && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">عرض أوامر الشراء متاح حسب صلاحيتك، أما إنشاء المورد والاعتماد والاستلام فتتطلب مدير المؤسسة.</section>}
    </main>
  );
}
