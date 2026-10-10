import { useState } from "react";
import { trpc } from "@/lib/trpc";

type Asset = { id: string; name: string; assetCode: string };
type Order = { id: string; title: string; status: string; assetName: string };
export default function OwnerMaintenancePanel() {
  const ready = trpc.ownerMaintenance.readiness.useQuery(undefined, { retry: false });
  const enabled = ready.data?.assets === true && ready.data?.plans === true && ready.data?.orders === true;
  const assets = trpc.ownerMaintenance.listAssets.useQuery(undefined, { enabled, retry: false });
  const plans = trpc.ownerMaintenance.listPlans.useQuery(undefined, { enabled, retry: false });
  const orders = trpc.ownerMaintenance.listWorkOrders.useQuery({ limit: 100 }, { enabled, retry: false });
  const [branch, setBranch] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [assetId, setAssetId] = useState("");
  const [planName, setPlanName] = useState("");
  const [date, setDate] = useState("");
  const [days, setDays] = useState("30");
  const [notice, setNotice] = useState("");
  const refresh = async () => { await Promise.all([assets.refetch(), plans.refetch(), orders.refetch()]); };
  const onError = (error: { message: string }) => setNotice(error.message);
  const createAsset = trpc.ownerMaintenance.createAsset.useMutation({ onError, onSuccess: async () => { setNotice("تم حفظ الأصل داخل المؤسسة المرتبطة بحساب المالك."); await refresh(); } });
  const createPlan = trpc.ownerMaintenance.createPlan.useMutation({ onError, onSuccess: async () => { setNotice("تم حفظ خطة الصيانة الوقائية."); await refresh(); } });
  const generate = trpc.ownerMaintenance.generateDue.useMutation({ onError, onSuccess: async result => { setNotice(`أوامر الصيانة الجديدة: ${result.created}`); await refresh(); } });
  const start = trpc.ownerMaintenance.startWorkOrder.useMutation({ onError, onSuccess: refresh });
  const complete = trpc.ownerMaintenance.completeWorkOrder.useMutation({ onError, onSuccess: refresh });
  if (ready.isLoading) return <p>جارٍ فحص اتصال الصيانة…</p>;
  if (ready.isError || !enabled) return <p role="alert">الصيانة غير متاحة حتى اكتمال مخططها واتصالها. لم تُعرض بيانات منشأة.</p>;
  const failure = assets.error || plans.error || orders.error;
  if (failure) return <p role="alert" className="text-red-700">{failure.message}</p>;
  const assetRows = (assets.data ?? []) as Asset[];
  const orderRows = (orders.data ?? []) as Order[];
  const pending = createAsset.isPending || createPlan.isPending || generate.isPending || start.isPending || complete.isPending;
  return <section className="mt-5 space-y-4 rounded-xl border border-blue-300 bg-white p-4">
    <h3 className="font-bold">الصيانة الوقائية — تشغيل داخلي للمالك</h3>
    <p className="text-sm text-slate-600">أصول وخطط وأوامر عمل دورية. هذا المسار مستقل عن التنبؤ بالأعطال، ولا يشغّل آلات أو يحوّل أموالًا. جميع البيانات تتبع المؤسسة المرتبطة بحسابك.</p>
    {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm">{notice}</p>}
    <form className="grid gap-2 sm:grid-cols-3" onSubmit={event => { event.preventDefault(); createAsset.mutate({ branchId: Number(branch), assetCode: code, name }); }}>
      <label className="text-sm">رقم الموقع المعتمد<input className="mt-1 w-full rounded border p-2" type="number" min="1" required value={branch} onChange={event => setBranch(event.target.value)} /></label>
      <label className="text-sm">رمز الأصل<input className="mt-1 w-full rounded border p-2" required value={code} onChange={event => setCode(event.target.value)} /></label>
      <label className="text-sm">اسم الأصل<input className="mt-1 w-full rounded border p-2" required minLength={2} value={name} onChange={event => setName(event.target.value)} /></label>
      <button disabled={pending} className="rounded bg-blue-700 p-2 text-white">حفظ أصل الصيانة</button>
    </form>
    <form className="grid gap-2 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); createPlan.mutate({ assetId, name: planName, frequencyDays: Number(days), nextDueDate: date }); }}>
      <label className="text-sm">الأصل<select className="mt-1 w-full rounded border p-2" required value={assetId} onChange={event => setAssetId(event.target.value)}><option value="">اختر أصلًا محفوظًا</option>{assetRows.map(asset => <option key={asset.id} value={asset.id}>{asset.name} — {asset.assetCode}</option>)}</select></label>
      <label className="text-sm">اسم خطة الصيانة<input className="mt-1 w-full rounded border p-2" required minLength={2} value={planName} onChange={event => setPlanName(event.target.value)} /></label>
      <label className="text-sm">التكرار بالأيام<input className="mt-1 w-full rounded border p-2" type="number" min="1" max="3650" required value={days} onChange={event => setDays(event.target.value)} /></label>
      <label className="text-sm">موعد الاستحقاق<input className="mt-1 w-full rounded border p-2" type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
      <button disabled={pending} className="rounded bg-blue-700 p-2 text-white">حفظ خطة وقائية</button>
    </form>
    <button type="button" disabled={pending} onClick={() => generate.mutate()} className="rounded border border-blue-500 p-2 text-blue-800">توليد أوامر الصيانة المستحقة</button>
    <div className="space-y-2">{orderRows.map(order => <div key={order.id} className="rounded border p-3"><p>{order.title} — {order.assetName}</p><p className="text-xs text-slate-600">{order.status}</p>{order.status === "OPEN" && <button disabled={pending} onClick={() => start.mutate({ id: order.id })} className="m-1 rounded border p-2">بدء العمل</button>}{order.status === "IN_PROGRESS" && <button disabled={pending} onClick={() => complete.mutate({ id: order.id })} className="m-1 rounded border p-2">إكمال العمل وتحديث موعد الخطة</button>}</div>)}{!orders.isLoading && !orderRows.length && <p className="text-sm text-slate-500">لا توجد أوامر صيانة محفوظة.</p>}</div>
  </section>;
}
