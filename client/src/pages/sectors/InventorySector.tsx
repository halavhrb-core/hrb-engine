import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Package, Warehouse, ArrowUpDown, Plus, AlertTriangle } from "lucide-react";
import {
  HRBSectorShell, HRBLoadingState, HRBErrorState, HRBEmptyState,
  HRBKpiCard, HRBSearchBar
} from "@/components/HRBSectorShell";

const INPUT_CLS = "w-full rounded-xl px-3 py-2 text-sm text-white border outline-none transition-colors";
const INPUT_STYLE = { background: "oklch(0.18 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };
const BTN_PRIMARY = { background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" };
const DLGCLS = { background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };

// Mirrors the server's `stockMovement` enum in server/routers/inventory.ts.
// Kept as one list so a value can never drift out of the set the server accepts,
// which is what silently broke every movement submission before.
const MOVEMENT_TYPES = [
  ["purchase", "شراء"],
  ["sale", "بيع"],
  ["return", "مرتجع"],
  ["waste", "هالك"],
  ["damage", "تالف"],
  ["adjustment_in", "تسوية بالزيادة"],
  ["adjustment_out", "تسوية بالنقص"],
  ["transfer_in", "تحويل وارد"],
  ["transfer_out", "تحويل صادر"],
] as const;

type InventoryMovementType = (typeof MOVEMENT_TYPES)[number][0];
export type InventoryTab = "items" | "movements" | "warehouses";

type InventorySectorProps = {
  initialTab?: InventoryTab;
};

// Movements that reduce stock, used only for the sign shown next to a quantity.
const OUTBOUND_MOVEMENTS = new Set<string>(["sale", "waste", "damage", "adjustment_out", "transfer_out"]);

export default function InventorySector({ initialTab = "items" }: InventorySectorProps) {
  const [tab, setTab] = useState<InventoryTab>(initialTab);
  const [search, setSearch] = useState("");
  const [openItem, setOpenItem] = useState(false);
  const [openMove, setOpenMove] = useState(false);
  const [openWH, setOpenWH] = useState(false);
  const [newItem, setNewItem] = useState({ sku:"", name:"", nameEn:"", category:"", unit:"", costPrice:0, sellingPrice:0, minStock:0, warehouseId:0 });
  // Movement types must be the server's vocabulary, not a shorter UI-only set.
  // The old "in"/"out"/"transfer"/"adjustment" values did not exist on the
  // server enum, and the dropdown even offered "adjust", a fifth value absent
  // from its own type. Every submission would have been rejected. The labels
  // stay Arabic; only the wire values are now the real ones.
  const [newMove, setNewMove] = useState({ itemId:0, warehouseId:0, type:"purchase" as InventoryMovementType, qty:1, notes:"" });
  const [newWH, setNewWH] = useState({ code:"", name:"", nameEn:"", location:"", capacity:0 });

  const stats = trpc.inventory.getStats.useQuery();
  const items = trpc.inventory.listItems.useQuery({ search });
  const movements = trpc.inventory.listMovements.useQuery({ limit: 50 });
  const warehouses = trpc.inventory.listWarehouses.useQuery();
  const utils = trpc.useUtils();

  const createItem = trpc.inventory.createItem.useMutation({ onSuccess:()=>{ utils.inventory.listItems.invalidate(); utils.inventory.getStats.invalidate(); setOpenItem(false); toast.success("تمت إضافة الصنف"); }});
  // The real procedure is moveStock: it recomputes the balance inside a
  // transaction with FOR UPDATE and refuses to drive stock negative. `getStats`
  // is invalidated too, because a movement changes the totals the header shows.
  const createMove = trpc.inventory.moveStock.useMutation({ onSuccess:()=>{ utils.inventory.listMovements.invalidate(); utils.inventory.listItems.invalidate(); utils.inventory.getStats.invalidate(); setOpenMove(false); toast.success("تم تسجيل الحركة"); }, onError:(error)=>{ toast.error(error.message==="INSUFFICIENT_STOCK"?"الكمية المتاحة لا تكفي لهذه الحركة":error.message==="ITEM_NOT_FOUND"?"الصنف غير موجود":"تعذر تسجيل الحركة"); }});
  const createWH = trpc.inventory.createWarehouse.useMutation({ onSuccess:()=>{ utils.inventory.listWarehouses.invalidate(); setOpenWH(false); toast.success("تم إنشاء المستودع"); }});

  const s = stats.data as any;
  const itemList = (items.data as any[]||[]);
  const moveList = (movements.data as any[]||[]);
  const whList = (warehouses.data as any[]||[]);

  const filteredItems = itemList.filter(i => !search || i.name?.includes(search) || i.sku?.includes(search) || i.category?.includes(search));
  // listMovements returns item_name and item_sku; it has no warehouse column, so
  // filtering on warehouse_name silently matched nothing.
  const filteredMoves = moveList.filter(m => !search || m.item_name?.includes(search) || m.item_sku?.includes(search));
  const filteredWH = whList.filter(w => !search || w.name?.includes(search) || w.code?.includes(search));

  // Keyed by the server's movement values. The previous map was keyed by the
  // UI-only vocabulary, so a real row from the database always fell through to
  // the raw English value and grey.
  const moveTypeMap: Record<string,{label:string,color:string}> = {
    purchase:       {label:"شراء",             color:"oklch(0.55 0.18 145)"},
    sale:           {label:"بيع",              color:"oklch(0.58 0.22 25)"},
    return:         {label:"مرتجع",           color:"oklch(0.60 0.16 190)"},
    waste:          {label:"هالك",             color:"oklch(0.55 0.18 40)"},
    damage:         {label:"تالف",             color:"oklch(0.52 0.20 15)"},
    adjustment_in:  {label:"تسوية بالزيادة", color:"oklch(0.65 0.15 75)"},
    adjustment_out: {label:"تسوية بالنقص",  color:"oklch(0.62 0.15 55)"},
    transfer_in:    {label:"تحويل وارد",     color:"oklch(0.55 0.20 264)"},
    transfer_out:   {label:"تحويل صادر",     color:"oklch(0.50 0.20 285)"},
  };

  return (
    <HRBSectorShell
      title="المستودعات والمخزون"
      subtitle="إدارة الأصناف والحركات والمستودعات"
      headerActions={
        <div className="flex gap-2">
          <Dialog open={openMove} onOpenChange={setOpenMove}>
            <DialogTrigger asChild>
              <button className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1"
                style={{borderColor:"oklch(0.42 0.22 264 / 0.4)",color:"oklch(0.55 0.20 264)"}}>
                <ArrowUpDown className="w-3.5 h-3.5"/>حركة
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">تسجيل حركة مخزون</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Select onValueChange={v=>setNewMove({...newMove,itemId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="اختر الصنف"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{itemList.map((i:any)=><SelectItem key={i.id} value={String(i.id)} className="text-white">{i.name} ({i.sku})</SelectItem>)}</SelectContent>
                </Select>
                <Select onValueChange={v=>setNewMove({...newMove,warehouseId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="اختر المستودع"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{whList.map((w:any)=><SelectItem key={w.id} value={String(w.id)} className="text-white">{w.name}</SelectItem>)}</SelectContent>
                </Select>
                <Select onValueChange={v=>setNewMove({...newMove,type:v as InventoryMovementType})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="نوع الحركة"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>
                    {MOVEMENT_TYPES.map(([v,l])=><SelectItem key={v} value={v} className="text-white">{l}</SelectItem>)}
                  </SelectContent>
                </Select>
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="الكمية" value={newMove.qty} onChange={e=>setNewMove({...newMove,qty:Number(e.target.value)})} min={1}/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="ملاحظات (اختياري)" value={newMove.notes} onChange={e=>setNewMove({...newMove,notes:e.target.value})}/>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newMove.itemId||!newMove.warehouseId||createMove.isPending}
                  onClick={()=>createMove.mutate({ sector:"inventory", itemId:newMove.itemId, type:newMove.type, quantity:newMove.qty, notes:newMove.notes||undefined })}>
                  {createMove.isPending?"جاري الحفظ...":"تسجيل الحركة"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={openWH} onOpenChange={setOpenWH}>
            <DialogTrigger asChild>
              <button className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1"
                style={{borderColor:"oklch(0.55 0.18 145 / 0.4)",color:"oklch(0.55 0.18 145)"}}>
                <Warehouse className="w-3.5 h-3.5"/>مستودع
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">مستودع جديد</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="كود المستودع *" value={newWH.code} onChange={e=>setNewWH({...newWH,code:e.target.value})} required/>
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الاسم *" value={newWH.name} onChange={e=>setNewWH({...newWH,name:e.target.value})} required/>
                </div>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الاسم بالإنجليزية" value={newWH.nameEn} onChange={e=>setNewWH({...newWH,nameEn:e.target.value})} dir="ltr"/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الموقع" value={newWH.location} onChange={e=>setNewWH({...newWH,location:e.target.value})}/>
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="الطاقة الاستيعابية" value={newWH.capacity||""} onChange={e=>setNewWH({...newWH,capacity:Number(e.target.value)})} min={0}/>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newWH.code||!newWH.name||createWH.isPending}
                  onClick={()=>createWH.mutate(newWH)}>
                  {createWH.isPending?"جاري الإنشاء...":"إنشاء المستودع"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={openItem} onOpenChange={setOpenItem}>
            <DialogTrigger asChild>
              <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}>
                <Plus className="w-4 h-4"/>صنف جديد
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">إضافة صنف</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="SKU *" value={newItem.sku} onChange={e=>setNewItem({...newItem,sku:e.target.value})} dir="ltr" required/>
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الفئة" value={newItem.category} onChange={e=>setNewItem({...newItem,category:e.target.value})}/>
                </div>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="اسم الصنف *" value={newItem.name} onChange={e=>setNewItem({...newItem,name:e.target.value})} required/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="Item Name (English)" value={newItem.nameEn} onChange={e=>setNewItem({...newItem,nameEn:e.target.value})} dir="ltr"/>
                <div className="grid grid-cols-3 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الوحدة" value={newItem.unit} onChange={e=>setNewItem({...newItem,unit:e.target.value})}/>
                  <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="سعر التكلفة" value={newItem.costPrice||""} onChange={e=>setNewItem({...newItem,costPrice:Number(e.target.value)})} min={0}/>
                  <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="سعر البيع" value={newItem.sellingPrice||""} onChange={e=>setNewItem({...newItem,sellingPrice:Number(e.target.value)})} min={0}/>
                </div>
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="الحد الأدنى للمخزون" value={newItem.minStock||""} onChange={e=>setNewItem({...newItem,minStock:Number(e.target.value)})} min={0}/>
                <Select onValueChange={v=>setNewItem({...newItem,warehouseId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="المستودع الافتراضي"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{whList.map((w:any)=><SelectItem key={w.id} value={String(w.id)} className="text-white">{w.name}</SelectItem>)}</SelectContent>
                </Select>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newItem.sku||!newItem.name||createItem.isPending}
                  onClick={()=>createItem.mutate({
                    sku: newItem.sku.trim(),
                    name: newItem.name.trim(),
                    category: newItem.category.trim() || undefined,
                    unit: newItem.unit.trim() || "piece",
                    warehouseId: newItem.warehouseId > 0 ? newItem.warehouseId : undefined,
                    unitCost: newItem.costPrice,
                    sellPrice: newItem.sellingPrice,
                    minQuantity: newItem.minStock,
                    reorderPoint: newItem.minStock,
                    quantity: 0,
                  })}>
                  {createItem.isPending?"جاري الحفظ...":"حفظ الصنف"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      }
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4">
        <HRBKpiCard label="إجمالي الأصناف" value={s?.sku_count??0} />
        <HRBKpiCard label="قيمة المخزون" value={`${Number(s?.inventory_value??0).toLocaleString()} ر.س`} accent />
        <HRBKpiCard label="المستودعات" value={s?.warehouse_count??0} />
        <HRBKpiCard label="أصناف تحت الحد" value={s?.low_stock_count??0} />
      </div>

      {/* Low stock alert */}
      {(s?.low_stock_count??0) > 0 && (
        <div className="mx-4 mb-2 rounded-xl border p-3 flex items-center gap-2"
          style={{background:"oklch(0.65 0.15 75 / 0.06)",borderColor:"oklch(0.65 0.15 75 / 0.25)"}}>
          <AlertTriangle className="w-4 h-4 shrink-0" style={{color:"oklch(0.65 0.15 75)"}}/>
          <p className="text-xs" style={{color:"oklch(0.75 0.12 75)"}}>{s.low_stock_count} أصناف وصلت إلى الحد الأدنى للمخزون — يرجى المراجعة</p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 px-4 pb-2">
        {([["items","الأصناف",Package],["movements","الحركات",ArrowUpDown],["warehouses","المستودعات",Warehouse]] as [string,string,React.ElementType][]).map(([key,label,Icon])=>(
          <button key={String(key)} onClick={()=>setTab(key as any)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
            style={tab===key
              ?{background:"oklch(0.42 0.22 264)",color:"white"}
              :{background:"oklch(0.13 0.03 255)",color:"oklch(0.60 0.01 240)",border:"1px solid oklch(0.22 0.04 255)"}}>
            <Icon className="w-4 h-4"/>{String(label)}
          </button>
        ))}
      </div>

      <HRBSearchBar value={search} onChange={setSearch}
        placeholder={tab==="items"?"بحث بالاسم أو SKU...":tab==="movements"?"بحث في الحركات...":"بحث في المستودعات..."} />

      {/* Items */}
      {tab==="items" && (
        <>
          {items.isLoading && <HRBLoadingState message="جاري تحميل الأصناف..."/>}
          {items.isError && <HRBErrorState onRetry={()=>utils.inventory.listItems.invalidate()}/>}
          {!items.isLoading && !items.isError && filteredItems.length===0 && (
            <HRBEmptyState icon="📦" title="لا توجد أصناف" description="أضف صنفاً جديداً للبدء"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenItem(true)}>إضافة صنف</button>}/>
          )}
          <div className="overflow-x-auto px-4 pb-4">
            {filteredItems.length>0 && (
              <table className="w-full text-sm" role="table" aria-label="قائمة الأصناف">
                <thead>
                  <tr className="border-b" style={{borderColor:"oklch(0.22 0.04 255)"}}>
                    {["SKU","الصنف","الفئة","الوحدة","المخزون","الحد الأدنى","سعر التكلفة","سعر البيع"].map(h=>(
                      <th key={h} className="text-right py-3 px-3 font-medium text-xs" style={{color:"oklch(0.55 0.01 240)"}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((i:any)=>{
                    const isLow = (i.current_stock??0) <= (i.min_stock??0);
                    return (
                      <tr key={i.id} className="border-b transition-colors" style={{borderColor:"oklch(0.16 0.03 255)"}}
                        onMouseEnter={ev=>(ev.currentTarget.style.background="oklch(0.13 0.03 255)")}
                        onMouseLeave={ev=>(ev.currentTarget.style.background="transparent")}>
                        <td className="py-3 px-3 font-mono text-xs" style={{color:"oklch(0.55 0.20 264)"}}>{i.sku}</td>
                        <td className="py-3 px-3 font-semibold text-white">{i.name}</td>
                        <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{i.category||"—"}</td>
                        <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{i.unit||"—"}</td>
                        <td className="py-3 px-3">
                          <span className="text-sm font-bold" style={{color:isLow?"oklch(0.58 0.22 25)":"white"}}>{i.current_stock??0}</span>
                          {isLow && <AlertTriangle className="w-3 h-3 inline mr-1" style={{color:"oklch(0.58 0.22 25)"}}/>}
                        </td>
                        <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{i.min_stock??0}</td>
                        <td className="py-3 px-3 text-xs" style={{color:"oklch(0.65 0.15 75)"}}>{Number(i.cost_price??0).toLocaleString()} ر.س</td>
                        <td className="py-3 px-3 text-xs" style={{color:"oklch(0.55 0.18 145)"}}>{Number(i.selling_price??0).toLocaleString()} ر.س</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* Movements */}
      {tab==="movements" && (
        <>
          {movements.isLoading && <HRBLoadingState message="جاري تحميل الحركات..."/>}
          {movements.isError && <HRBErrorState onRetry={()=>utils.inventory.listMovements.invalidate()}/>}
          {!movements.isLoading && !movements.isError && filteredMoves.length===0 && (
            <HRBEmptyState icon="🔄" title="لا توجد حركات مخزون" description="سجّل أول حركة مخزون"/>
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredMoves.map((m:any)=>{
              const mt = moveTypeMap[m.movement_type]||{label:m.movement_type,color:"oklch(0.60 0.01 240)"};
              return (
                <div key={m.id} className="rounded-2xl border p-4 flex items-center gap-3"
                  style={{background:"oklch(0.13 0.03 255)",borderColor:"oklch(0.22 0.04 255)"}}>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-white text-sm">{m.item_name||"—"}</p>
                    <p className="text-xs mt-0.5" style={{color:"oklch(0.60 0.01 240)"}}>
                      {m.item_sku||"—"} · {m.created_at?new Date(m.created_at).toLocaleString("ar-SA"):"—"}
                    </p>
                    {m.notes && <p className="text-xs mt-0.5 truncate" style={{color:"oklch(0.55 0.01 240)"}}>{m.notes}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold" style={{color:mt.color}}>
                      {OUTBOUND_MOVEMENTS.has(m.movement_type)?"-":"+"}‏{m.quantity}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full border" style={{color:mt.color,background:`${mt.color.replace(")","")} / 0.1)`,borderColor:`${mt.color.replace(")","")} / 0.3)`}}>{mt.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Warehouses */}
      {tab==="warehouses" && (
        <>
          {warehouses.isLoading && <HRBLoadingState message="جاري تحميل المستودعات..."/>}
          {warehouses.isError && <HRBErrorState onRetry={()=>utils.inventory.listWarehouses.invalidate()}/>}
          {!warehouses.isLoading && !warehouses.isError && filteredWH.length===0 && (
            <HRBEmptyState icon="🏭" title="لا توجد مستودعات" description="أنشئ مستودعاً جديداً"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenWH(true)}>إنشاء مستودع</button>}/>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 pb-4">
            {filteredWH.map((w:any)=>(
              <div key={w.id} className="rounded-2xl border p-4"
                style={{background:"oklch(0.13 0.03 255)",borderColor:"oklch(0.22 0.04 255)",borderTopColor:"oklch(0.42 0.22 264)",borderTopWidth:"2px"}}>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{background:"oklch(0.42 0.22 264 / 0.15)"}}>
                    <Warehouse className="w-4 h-4" style={{color:"oklch(0.55 0.20 264)"}}/>
                  </div>
                  <div>
                    <p className="font-semibold text-white text-sm">{w.name}</p>
                    <p className="text-xs font-mono" style={{color:"oklch(0.55 0.20 264)"}}>{w.code}</p>
                  </div>
                </div>
                {w.location && <p className="text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{w.location}</p>}
                {w.capacity > 0 && <p className="text-xs mt-1" style={{color:"oklch(0.55 0.01 240)"}}>الطاقة: {Number(w.capacity).toLocaleString()}</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </HRBSectorShell>
  );
}
