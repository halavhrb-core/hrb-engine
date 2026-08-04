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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Package,
  Warehouse,
  TrendingDown,
  AlertTriangle,
  Plus,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  SectorPageShell,
  SectorPageState,
} from "@/components/business/SectorPageState";

export default function InventorySector() {
  const [tab, setTab] = useState<"items" | "movements" | "warehouses">("items");
  const [search, setSearch] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [newItem, setNewItem] = useState({
    warehouseId: 0,
    sku: "",
    name: "",
    category: "",
    unit: "قطعة",
    currentQty: 0,
    reorderLevel: 0,
    unitCost: 0,
  });
  const [movement, setMovement] = useState({
    itemId: 0,
    warehouseId: 0,
    type: "in" as "in" | "out" | "adjustment",
    qty: 1,
    reference: "",
    notes: "",
  });
  const [newWarehouse, setNewWarehouse] = useState({
    name: "",
    code: "",
    address: "",
    capacity: 0,
  });
  const [openItem, setOpenItem] = useState(false);
  const [openMove, setOpenMove] = useState(false);
  const [openWh, setOpenWh] = useState(false);

  const stats = trpc.inventory.getStats.useQuery();
  const warehouses = trpc.inventory.listWarehouses.useQuery();
  const items = trpc.inventory.listItems.useQuery({ search, lowStock });
  const movements = trpc.inventory.listMovements.useQuery({ limit: 50 });
  const utils = trpc.useUtils();

  const createItem = trpc.inventory.createItem.useMutation({
    onSuccess: () => {
      utils.inventory.listItems.invalidate();
      utils.inventory.getStats.invalidate();
      setOpenItem(false);
      toast.success("تمت إضافة الصنف");
    },
  });
  const addMovement = trpc.inventory.addMovement.useMutation({
    onSuccess: () => {
      utils.inventory.listItems.invalidate();
      utils.inventory.listMovements.invalidate();
      utils.inventory.getStats.invalidate();
      setOpenMove(false);
      toast.success("تمت العملية");
    },
    onError: e => toast.error(e.message),
  });
  const createWarehouse = trpc.inventory.createWarehouse.useMutation({
    onSuccess: () => {
      utils.inventory.listWarehouses.invalidate();
      setOpenWh(false);
      toast.success("تمت إضافة المستودع");
    },
  });

  const s = stats.data as any;
  const loading =
    stats.isLoading ||
    warehouses.isLoading ||
    items.isLoading ||
    movements.isLoading;
  const error =
    stats.error || warehouses.error || items.error || movements.error;

  return (
    <SectorPageShell
      title="إدارة المخزون"
      description="Inventory · تتبع المواد والبضائع في المستودعات"
    >
      <SectorPageState
        loading={loading}
        error={error}
        onRetry={() => {
          stats.refetch();
          warehouses.refetch();
          items.refetch();
          movements.refetch();
        }}
      />
      {!loading && !error && (
        <div>
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="sr-only">إجراءات المخزون</h2>
            </div>
            <div className="flex gap-3">
              <Dialog open={openWh} onOpenChange={setOpenWh}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="border-blue-500 text-blue-300 hover:bg-blue-900/30"
                  >
                    <Warehouse className="w-4 h-4 ml-2" />
                    مستودع جديد
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="bg-background border-border text-foreground"
                  dir="rtl"
                >
                  <DialogHeader>
                    <DialogTitle>إضافة مستودع</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <Input
                      placeholder="اسم المستودع"
                      value={newWarehouse.name}
                      onChange={e =>
                        setNewWarehouse({
                          ...newWarehouse,
                          name: e.target.value,
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="الرمز (مثال: WH-01)"
                      value={newWarehouse.code}
                      onChange={e =>
                        setNewWarehouse({
                          ...newWarehouse,
                          code: e.target.value,
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="العنوان"
                      value={newWarehouse.address}
                      onChange={e =>
                        setNewWarehouse({
                          ...newWarehouse,
                          address: e.target.value,
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      type="number"
                      placeholder="السعة الاستيعابية"
                      value={newWarehouse.capacity || ""}
                      onChange={e =>
                        setNewWarehouse({
                          ...newWarehouse,
                          capacity: Number(e.target.value),
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={() => createWarehouse.mutate(newWarehouse)}
                      disabled={!newWarehouse.name || !newWarehouse.code}
                    >
                      حفظ
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
              <Dialog open={openItem} onOpenChange={setOpenItem}>
                <DialogTrigger asChild>
                  <Button className="bg-blue-600 hover:bg-blue-700">
                    <Plus className="w-4 h-4 ml-2" />
                    صنف جديد
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="bg-background border-border text-foreground"
                  dir="rtl"
                >
                  <DialogHeader>
                    <DialogTitle>إضافة صنف مخزون</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <Select
                      onValueChange={v =>
                        setNewItem({ ...newItem, warehouseId: Number(v) })
                      }
                    >
                      <SelectTrigger className="bg-background border-input text-foreground">
                        <SelectValue placeholder="اختر المستودع" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {((warehouses.data as any[]) || []).map((w: any) => (
                          <SelectItem
                            key={w.id}
                            value={String(w.id)}
                            className="text-foreground"
                          >
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      placeholder="رمز الصنف (SKU)"
                      value={newItem.sku}
                      onChange={e =>
                        setNewItem({ ...newItem, sku: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="اسم الصنف"
                      value={newItem.name}
                      onChange={e =>
                        setNewItem({ ...newItem, name: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="الفئة (مثال: قطع غيار)"
                      value={newItem.category}
                      onChange={e =>
                        setNewItem({ ...newItem, category: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        type="number"
                        placeholder="الكمية"
                        value={newItem.currentQty || ""}
                        onChange={e =>
                          setNewItem({
                            ...newItem,
                            currentQty: Number(e.target.value),
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        type="number"
                        placeholder="حد إعادة الطلب"
                        value={newItem.reorderLevel || ""}
                        onChange={e =>
                          setNewItem({
                            ...newItem,
                            reorderLevel: Number(e.target.value),
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        type="number"
                        placeholder="تكلفة الوحدة"
                        value={newItem.unitCost || ""}
                        onChange={e =>
                          setNewItem({
                            ...newItem,
                            unitCost: Number(e.target.value),
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={() => createItem.mutate(newItem)}
                      disabled={
                        !newItem.sku || !newItem.name || !newItem.warehouseId
                      }
                    >
                      حفظ
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
            {[
              {
                label: "إجمالي الأصناف",
                value: s?.total_items ?? 0,
                icon: Package,
                color: "blue",
              },
              {
                label: "إجمالي الكميات",
                value: Number(s?.total_qty ?? 0).toLocaleString(),
                icon: Warehouse,
                color: "green",
              },
              {
                label: "قيمة المخزون (ر.س)",
                value: Number(s?.total_value ?? 0).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                }),
                icon: TrendingDown,
                color: "yellow",
              },
              {
                label: "أصناف منخفضة",
                value: s?.low_stock_count ?? 0,
                icon: AlertTriangle,
                color: "orange",
              },
              {
                label: "نفاد المخزون",
                value: s?.out_of_stock ?? 0,
                icon: AlertTriangle,
                color: "red",
              },
            ].map((k, i) => (
              <Card key={i} className="bg-card border-border">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-2">
                    <k.icon className={`w-5 h-5 text-${k.color}-400`} />
                  </div>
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

          {/* Tabs */}
          <div className="flex gap-2 mb-6">
            {[
              ["items", "الأصناف"],
              ["movements", "الحركات"],
              ["warehouses", "المستودعات"],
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

          {tab === "items" && (
            <div>
              <div className="flex gap-3 mb-4">
                <Input
                  placeholder="بحث..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="bg-slate-800 border-slate-600 text-foreground max-w-xs"
                />
                <Button
                  variant={lowStock ? "default" : "outline"}
                  onClick={() => setLowStock(!lowStock)}
                  className={
                    lowStock
                      ? "bg-orange-600"
                      : "border-slate-600 text-muted-foreground"
                  }
                >
                  <AlertTriangle className="w-4 h-4 ml-1" />
                  منخفض المخزون
                </Button>
                <Dialog open={openMove} onOpenChange={setOpenMove}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      className="border-green-500 text-green-300 hover:bg-green-900/30"
                    >
                      <ArrowUp className="w-4 h-4 ml-1" />
                      حركة مخزون
                    </Button>
                  </DialogTrigger>
                  <DialogContent
                    className="bg-background border-border text-foreground"
                    dir="rtl"
                  >
                    <DialogHeader>
                      <DialogTitle>إضافة حركة مخزون</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3">
                      <Select
                        onValueChange={v =>
                          setMovement({ ...movement, itemId: Number(v) })
                        }
                      >
                        <SelectTrigger className="bg-background border-input text-foreground">
                          <SelectValue placeholder="اختر الصنف" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border">
                          {((items.data as any[]) || []).map((it: any) => (
                            <SelectItem
                              key={it.id}
                              value={String(it.id)}
                              className="text-foreground"
                            >
                              {it.name} ({it.sku})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        onValueChange={v =>
                          setMovement({ ...movement, warehouseId: Number(v) })
                        }
                      >
                        <SelectTrigger className="bg-background border-input text-foreground">
                          <SelectValue placeholder="اختر المستودع" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border">
                          {((warehouses.data as any[]) || []).map((w: any) => (
                            <SelectItem
                              key={w.id}
                              value={String(w.id)}
                              className="text-foreground"
                            >
                              {w.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        onValueChange={v =>
                          setMovement({ ...movement, type: v as any })
                        }
                      >
                        <SelectTrigger className="bg-background border-input text-foreground">
                          <SelectValue placeholder="نوع الحركة" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover border-border">
                          <SelectItem value="in" className="text-foreground">
                            وارد (إضافة)
                          </SelectItem>
                          <SelectItem value="out" className="text-foreground">
                            صادر (سحب)
                          </SelectItem>
                          <SelectItem
                            value="adjustment"
                            className="text-foreground"
                          >
                            تسوية
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        placeholder="الكمية"
                        value={movement.qty}
                        onChange={e =>
                          setMovement({
                            ...movement,
                            qty: Number(e.target.value),
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        placeholder="المرجع (رقم أمر الشراء...)"
                        value={movement.reference}
                        onChange={e =>
                          setMovement({
                            ...movement,
                            reference: e.target.value,
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        placeholder="ملاحظات"
                        value={movement.notes}
                        onChange={e =>
                          setMovement({ ...movement, notes: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Button
                        className="w-full bg-green-600 hover:bg-green-700"
                        onClick={() => addMovement.mutate(movement)}
                        disabled={!movement.itemId || !movement.warehouseId}
                      >
                        تنفيذ
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      {[
                        "SKU",
                        "الاسم",
                        "الفئة",
                        "الكمية",
                        "حد الطلب",
                        "التكلفة",
                        "القيمة",
                        "المستودع",
                        "الحالة",
                      ].map(h => (
                        <th
                          key={h}
                          className="text-right py-3 px-4 font-medium"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {((items.data as any[]) || []).map((it: any) => (
                      <tr
                        key={it.id}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <td className="py-3 px-4 font-mono text-blue-300">
                          {it.sku}
                        </td>
                        <td className="py-3 px-4 text-foreground font-medium">
                          {it.name}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {it.category || "—"}
                        </td>
                        <td className="py-3 px-4 text-foreground font-bold">
                          {Number(it.current_qty).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {Number(it.reorder_level).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {Number(it.unit_cost).toLocaleString()} ر.س
                        </td>
                        <td className="py-3 px-4 text-yellow-300">
                          {(
                            Number(it.current_qty) * Number(it.unit_cost)
                          ).toLocaleString(undefined, {
                            maximumFractionDigits: 0,
                          })}{" "}
                          ر.س
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {it.warehouse_name || "—"}
                        </td>
                        <td className="py-3 px-4">
                          {Number(it.current_qty) === 0 ? (
                            <Badge className="bg-red-900/50 text-red-300">
                              نفاد
                            </Badge>
                          ) : Number(it.current_qty) <=
                            Number(it.reorder_level) ? (
                            <Badge className="bg-orange-900/50 text-orange-300">
                              منخفض
                            </Badge>
                          ) : (
                            <Badge className="bg-green-900/50 text-green-300">
                              متوفر
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                    {((items.data as any[]) || []).length === 0 && (
                      <tr>
                        <td
                          colSpan={9}
                          className="text-center py-12 text-muted-foreground"
                        >
                          لا توجد أصناف — أضف صنفاً جديداً
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "movements" && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    {[
                      "الصنف",
                      "SKU",
                      "النوع",
                      "الكمية",
                      "قبل",
                      "بعد",
                      "المرجع",
                      "المستودع",
                      "التاريخ",
                    ].map(h => (
                      <th key={h} className="text-right py-3 px-4 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {((movements.data as any[]) || []).map(
                    (m: any, i: number) => (
                      <tr
                        key={i}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <td className="py-3 px-4 text-foreground">
                          {m.item_name}
                        </td>
                        <td className="py-3 px-4 font-mono text-blue-300">
                          {m.sku}
                        </td>
                        <td className="py-3 px-4">
                          {m.type === "in" ? (
                            <Badge className="bg-green-900/50 text-green-300">
                              <ArrowUp className="w-3 h-3 inline ml-1" />
                              وارد
                            </Badge>
                          ) : m.type === "out" ? (
                            <Badge className="bg-red-900/50 text-red-300">
                              <ArrowDown className="w-3 h-3 inline ml-1" />
                              صادر
                            </Badge>
                          ) : (
                            <Badge className="bg-yellow-900/50 text-yellow-300">
                              تسوية
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-foreground">
                          {Number(m.qty).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {Number(m.qty_before).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {Number(m.qty_after).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {m.reference || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {m.warehouse_name || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-xs">
                          {new Date(m.created_at).toLocaleString("ar-SA")}
                        </td>
                      </tr>
                    )
                  )}
                  {((movements.data as any[]) || []).length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center py-12 text-muted-foreground"
                      >
                        لا توجد حركات مخزون بعد
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "warehouses" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {((warehouses.data as any[]) || []).map((w: any) => (
                <Card key={w.id} className="bg-card border-border">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-foreground flex items-center gap-2">
                      <Warehouse className="w-5 h-5 text-blue-400" />
                      {w.name}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-sm text-muted-foreground space-y-1">
                      <div>
                        الرمز:{" "}
                        <span className="text-blue-300 font-mono">
                          {w.code}
                        </span>
                      </div>
                      {w.address && (
                        <div>
                          العنوان:{" "}
                          <span className="text-foreground">{w.address}</span>
                        </div>
                      )}
                      {w.capacity && (
                        <div>
                          السعة:{" "}
                          <span className="text-foreground">
                            {Number(w.capacity).toLocaleString()}
                          </span>
                        </div>
                      )}
                      <div>
                        الحالة:{" "}
                        <Badge
                          className={
                            w.is_active
                              ? "bg-green-900/50 text-green-300"
                              : "bg-red-900/50 text-red-300"
                          }
                        >
                          {w.is_active ? "نشط" : "غير نشط"}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
              {((warehouses.data as any[]) || []).length === 0 && (
                <div className="col-span-3 text-center py-12 text-muted-foreground">
                  لا توجد مستودعات — أضف مستودعاً جديداً
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </SectorPageShell>
  );
}
