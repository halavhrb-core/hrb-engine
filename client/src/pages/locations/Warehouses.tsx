import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Warehouse } from "lucide-react";
import { trpc } from "@/lib/trpc";
export default function Warehouses() {
  const navigate = useNavigate();
  const access = trpc.modules.canAccessRoute.useQuery(
    { route: "/inventory" },
    { retry: 1 }
  );
  const modules = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const list = trpc.inventory.listWarehouses.useQuery(undefined, {
    enabled: access.data?.allowed === true,
    retry: 1,
  });
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const sites = trpc.siteOperations.listSites.useQuery();
  const [siteId, setSiteId] = useState("");
  const [saved, setSaved] = useState(false);
  const create = trpc.inventory.createWarehouse.useMutation({
    onSuccess: async () => {
      setSaved(true);
      setName("");
      setCode("");
      setAddress("");
      await list.refetch();
    },
  });
  const factoryMode = modules.data?.activityTemplate === "FACTORY";
  const missingFactorySite = factoryMode && !sites.isLoading && !sites.isError && (sites.data?.length ?? 0) === 0;
  const rows = (list.data ?? []) as {
    id: number;
    name: string;
    code: string;
    address: string | null;
  }[];
  return (
    <main dir="rtl" className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Warehouse className="h-6 w-6 text-primary" />
        المستودعات
      </h1>
      {access.isLoading ? (
        <p>جارٍ التحقق من صلاحيات الحساب…</p>
      ) : access.isError ? (
        <p role="alert">
          تعذر التحقق من الصلاحية.{" "}
          <button type="button" onClick={() => void access.refetch()}>
            إعادة المحاولة
          </button>
        </p>
      ) : !access.data?.allowed ? (
        <p>
          حسابك لا يملك صلاحية إدارة مخزون المستودع. راجع مدير المؤسسة لمنح
          صلاحية المهمة.
        </p>
      ) : (
        <>
          {missingFactorySite && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <h2 className="font-black text-amber-950">اربط المستودع بموقع المصنع أولاً</h2>
              <p className="mt-2 text-sm text-amber-900">في نشاط المصنع لا ننشئ مستودعاً معزولاً عن الموقع التشغيلي.</p>
              <button type="button" onClick={() => navigate("/locations/branches")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح إعداد مواقع المصنع</button>
            </section>
          )}
          <form
            className="space-y-4 rounded-2xl border p-5"
            onSubmit={event => {
              event.preventDefault();
              setSaved(false);
              create.mutate({
                name: name.trim(),
                code: code.trim(),
                address: address.trim() || undefined,
                ...(siteId ? { branchId: Number(siteId) } : {}),
              });
            }}
          >
            <h2 className="text-lg font-bold">إضافة مستودع</h2>
            <label className="block">
              الموقع
              <select
                required={factoryMode}
                className="block w-full rounded border p-2"
                value={siteId}
                onChange={e => setSiteId(e.target.value)}
              >
                <option value="">{factoryMode ? "اختر موقع المصنع" : "بدون ربط موقع"}</option>
                {sites.data?.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              اسم المستودع
              <input
                required
                minLength={2}
                maxLength={128}
                value={name}
                onChange={event => {
                  setName(event.target.value);
                  setSaved(false);
                }}
                className="mt-2 min-h-11 w-full rounded-xl border bg-background px-3"
              />
            </label>
            <label className="block text-sm font-medium">
              رمز المستودع
              <input
                required
                maxLength={64}
                value={code}
                onChange={event => setCode(event.target.value)}
                className="mt-2 min-h-11 w-full rounded-xl border bg-background px-3"
              />
            </label>
            <label className="block text-sm font-medium">
              العنوان (اختياري)
              <input
                maxLength={1000}
                value={address}
                onChange={event => setAddress(event.target.value)}
                className="mt-2 min-h-11 w-full rounded-xl border bg-background px-3"
              />
            </label>
            <button
              type="submit"
              disabled={
                create.isPending || name.trim().length < 2 || !code.trim() || (factoryMode && !siteId)
              }
              className="min-h-11 rounded-xl bg-primary px-5 font-bold text-primary-foreground disabled:opacity-50"
            >
              {create.isPending ? "جارٍ الحفظ…" : "حفظ المستودع"}
            </button>
            {create.isError && (
              <p role="alert">
                تعذر حفظ المستودع. تحقق من تفعيل المؤسسة وبيانات النموذج، ثم أعد
                المحاولة.
              </p>
            )}
            {saved && <p role="status">حُفظ المستودع في حساب المؤسسة.</p>}
          </form>
          <section className="space-y-3 rounded-2xl border p-5">
            <h2 className="text-lg font-bold">المستودعات المسجلة</h2>
            {list.isLoading ? (
              <p>جارٍ تحميل المستودعات…</p>
            ) : list.isError ? (
              <p role="alert">
                تعذر قراءة المستودعات؛ لا تعني هذه الحالة أن القائمة فارغة.{" "}
                <button type="button" onClick={() => void list.refetch()}>
                  إعادة المحاولة
                </button>
              </p>
            ) : rows.length ? (
              rows.map(row => (
                <article key={row.id} className="rounded-xl border p-4">
                  <h3 className="font-semibold">{row.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {row.code}
                    {row.address ? " · " + row.address : ""}
                  </p>
                </article>
              ))
            ) : (
              <p>لا توجد مستودعات مسجلة. أضف أول مستودع من النموذج أعلاه.</p>
            )}
          </section>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate("/inventory")}
              className="min-h-11 rounded-xl border px-4"
            >
              إدخال الأصناف وحركات المخزون
            </button>
            <button
              type="button"
              onClick={() => navigate("/smart-capture")}
              className="min-h-11 rounded-xl border px-4"
            >
              تصوير الموقع وقياس التغطية
            </button>
          </div>
        </>
      )}
    </main>
  );
}
