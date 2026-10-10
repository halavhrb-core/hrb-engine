import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function InventoryStockCount() {
  const utils = trpc.useUtils();
  const [warehouseId, setWarehouseId] = useState("");
  const [search, setSearch] = useState("");
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [message, setMessage] = useState("");

  const warehouses = trpc.inventory.listWarehouses.useQuery();
  const items = trpc.inventory.listItems.useQuery({
    warehouseId: warehouseId ? Number(warehouseId) : undefined,
    search,
    lowStock: false,
    limit: 200,
  });

  const rows = useMemo(() => items.data ?? [], [items.data]);

  const adjustment = trpc.inventory.moveStock.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.inventory.listItems.invalidate(),
        utils.inventory.listMovements.invalidate(),
        utils.inventory.getStats.invalidate(),
      ]);
    },
  });

  const applyCount = async (item: any) => {
    const raw = counts[item.id];
    if (raw === undefined || raw === "") return;

    const counted = Number(raw);
    const current = Number(item.quantity ?? 0);

    if (!Number.isSafeInteger(counted) || counted < 0) {
      setMessage("أدخل كمية فعلية صحيحة.");
      return;
    }

    const difference = counted - current;
    if (difference === 0) {
      setMessage("الكمية الفعلية مطابقة للكمية المسجلة.");
      return;
    }

    try {
      await adjustment.mutateAsync({
        sector: "inventory",
        itemId: Number(item.id),
        type: difference > 0 ? "adjustment_in" : "adjustment_out",
        quantity: Math.abs(difference),
        expectedQuantity: current,
        notes: "تسوية ناتجة عن جرد فعلي",
      });
      setCounts((currentCounts) => ({ ...currentCounts, [item.id]: "" }));
      setMessage("تمت تسوية " + String(item.name) + " بفرق " + String(Math.abs(difference)) + ".");
    } catch {
      await utils.inventory.listItems.invalidate();
      setMessage("لم تُعتمد التسوية. ربما تغير الرصيد؛ راجع الكمية المحدثة وأعد الجرد قبل المحاولة.");
    }
  };

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الجرد الفعلي</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          أدخل الكمية الموجودة فعليًا، وستُسجل الفروقات كحركة تسوية موثقة في المخزون.
        </p>
      </header>

      <section className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2">
        <label className="text-sm font-medium">
          المستودع
          <select
            value={warehouseId}
            onChange={(event) => setWarehouseId(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          >
            <option value="">كل المستودعات</option>
            {(warehouses.data ?? []).map((warehouse: any) => (
              <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium">
          البحث
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="اسم الصنف أو رمزه"
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>
      </section>

      {message ? <p role="status" className="rounded-xl border bg-muted/40 p-3 text-sm">{message}</p> : null}
      {items.isLoading ? <p>جارٍ تحميل الأصناف…</p> : null}
      {items.isError ? <p className="text-red-700">تعذر تحميل المخزون.</p> : null}

      {!items.isLoading && !items.isError && rows.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد أصناف في النطاق المحدد. أضف الأصناف أولًا ثم ابدأ الجرد.
        </p>
      ) : null}

      <section className="space-y-3">
        {rows.map((item: any) => {
          const current = Number(item.quantity ?? 0);
          const counted = counts[item.id] === undefined || counts[item.id] === "" ? null : Number(counts[item.id]);
          const difference = counted === null || !Number.isFinite(counted) ? null : counted - current;

          return (
            <article key={item.id} className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[1fr_140px_140px_120px] md:items-end">
              <div>
                <h2 className="font-bold">{item.name}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.sku} · {item.warehouse_name ?? "دون مستودع"} · المسجل: {current}
                </p>
              </div>

              <label className="text-xs font-medium">
                الكمية الفعلية
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={counts[item.id] ?? ""}
                  onChange={(event) =>
                    setCounts((currentCounts) => ({ ...currentCounts, [item.id]: event.target.value }))
                  }
                  className="mt-1 min-h-10 w-full rounded-lg border bg-background px-3"
                />
              </label>

              <div className="rounded-lg bg-muted/50 p-2 text-sm">
                الفرق: {difference === null ? "—" : difference}
              </div>

              <button
                type="button"
                disabled={adjustment.isPending || difference === null || difference === 0}
                onClick={() => void applyCount(item)}
                className="min-h-10 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                اعتماد الفرق
              </button>
            </article>
          );
        })}
      </section>
    </main>
  );
}
