import { useState } from "react";
import SectorLayout from "@/components/SectorLayout";
import { trpc } from "@/lib/trpc";
import { workshopAccess } from "@shared/workshop-read";
import { Wrench, Package, BarChart3, Settings } from "lucide-react";

const navigation = [
  { path: "/sectors/maintenance", label: "أوامر الورشة", icon: Wrench, module: "maintenance", grant: "inventory" },
  { path: "/inventory/spare-parts", label: "قطع الغيار", icon: Package, module: "inventory", grant: "inventory" },
  { path: "/inventory/spare-parts-dispatch", label: "الصرف العام للقطع", icon: Package, module: "inventory", grant: "inventory" },
  { path: "/accounting/fixed-assets", label: "الأصول الثابتة", icon: Settings, module: "accounting", grant: "accounting" },
  { path: "/reports", label: "التقارير", icon: BarChart3, module: "reports", grant: "reports" },
] as const;

function Failure({ code, retry }: { code?: string; retry: () => void }) {
  if (code === "UNAUTHORIZED") return <p role="alert">انتهت الجلسة. <a href="/login" className="underline">تسجيل الدخول</a></p>;
  if (code === "FORBIDDEN") return <p role="alert">لا تملك صلاحية عرض أوامر الصيانة.</p>;
  return <p role="alert">تعذّر تحميل الأوامر. <button type="button" className="underline" onClick={retry}>إعادة المحاولة</button></p>;
}

function Orders({ scope }: { scope: string }) {
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = trpc.inventory.workshopOrders.useQuery({ scope, search, page }, {
    retry: false, gcTime: 0, refetchOnMount: "always",
  });
  const result = query.data;
  const pending = query.isLoading || query.isFetching;
  const retry = () => void query.refetch();
  return <>
    <form className="flex flex-wrap gap-2" onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      if (term.trim() === search && page === 1) retry();
      setSearch(term.trim());
      setPage(1);
    }}>
      <input type="search" aria-label="رقم أمر الورشة" placeholder="رقم أمر الورشة"
        className="min-w-0 grow rounded-lg border bg-white p-3"
        value={term} maxLength={64} onChange={event => setTerm(event.target.value)} />
      <button type="submit" disabled={pending} className="rounded-lg bg-orange-800 px-5 py-3 text-white">بحث</button>
      {(term || search) && <button type="button" className="underline" disabled={pending}
        onClick={() => { setTerm(""); setSearch(""); setPage(1); }}>مسح البحث</button>}
    </form>
    {pending ? <p role="status">جارٍ تحميل الأوامر…</p>
      : query.isError || !result || result.tenantId !== scope || result.search !== search || result.page !== page
        ? <Failure code={query.error?.data?.code} retry={retry} />
        : <>
          {!result.items.length ? <p role="status">{search ? "لم يُعثر على أمر مطابق." :
            page > 1 ? "لا توجد أوامر أخرى." : "لم تُسجل أوامر ورشة لهذه المؤسسة."}</p>
            : <ul className="space-y-3">{result.items.map(order => <li key={order.id}
              className="space-y-3 rounded-xl border bg-white p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <h3 className="font-bold">أمر <bdi>{order.number}</bdi></h3><span>{order.state}</span>
              </div>
              {result.fleet && <p>المركبة {order.plate ? <bdi>{order.plate}</bdi> : "غير مرتبطة بسجل مركبة متاح"}</p>}
              {result.assets && <p>{!result.hasAssets ? "سجل الأصول غير متاح." :
                order.assetCandidate ? <>أصل محتمل بتطابق اللوحة فقط <bdi>{order.assetCandidate}</bdi></> :
                  "لا توجد مطابقة موثقة باللوحة."}</p>}
              {!order.lines.length ? <p>لم تُسجل قطع لهذا الأمر.</p> : <details>
                <summary className="cursor-pointer font-semibold">بنود القطع وحالات الحجز</summary>
                <ul className="mt-2 divide-y">{order.lines.map(line => <li key={line.id} className="py-2">
                  <p>{line.part || "مرجع قطعة غير متاح"} × <bdi>{line.quantity}</bdi></p>
                  {result.pricing && line.amount !== null && <p>مبلغ البند المسجل <bdi>{line.amount}</bdi> ر.س</p>}
                  <p>{line.reservation || "لا يوجد حجز مطابق مثبت."}</p>
                </li>)}</ul>
                {order.moreLines && <p>تظهر أول 50 قطعة فقط.</p>}
              </details>}
              <p className="text-sm text-amber-950">الأجرة واعتماد التسليم غير مثبتين في هذا السجل.</p>
            </li>)}</ul>}
          <nav aria-label="صفحات الأوامر" className="flex items-center gap-4">
            <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">السابق</button>
            <span>الصفحة {page}</span>
            <button type="button" disabled={!result.hasMore || page >= 1000000} onClick={() => setPage(page + 1)} className="disabled:opacity-40">التالي</button>
            <button type="button" onClick={retry} className="mr-auto underline">تحديث</button>
          </nav>
        </>}
  </>;
}

export default function MaintenanceSector() {
  const config = trpc.modules.current.useQuery(undefined, { retry: false, refetchOnMount: "always" });
  const current = config.data;
  if (config.isFetching || config.isLoading) return <p role="status">جارٍ التحقق من الصلاحيات…</p>;
  if (config.isError || !current) return <Failure code={config.error?.data?.code} retry={() => void config.refetch()} />;
  if (!current.tenant.id || current.access.isPlatformOwner
    || !workshopAccess(current.enabledModules, current.access.permissions).read) {
    return <p role="alert">يتطلب السجل تفعيل الصيانة وصلاحية المخزون.</p>;
  }
  const allowed = navigation.filter(item => current.enabledModules.includes(item.module)
    && current.access.permissions.includes(item.grant));
  return <SectorLayout sectorName="الصيانة والأصول" sectorColor="from-orange-600 to-orange-800" navItems={allowed} sectorIcon={Wrench}>
    <div className="mx-auto max-w-4xl space-y-4 p-4 text-gray-900 sm:p-6" dir="rtl">
      <h2 className="text-xl font-bold">أوامر الورشة</h2>
      <p className="text-sm">الصرف العام مستقل عن بنود الأمر. اكتمال العمل وحده لا يثبت تسليم المركبة.</p>
      <Orders key={current.tenant.id} scope={current.tenant.id} />
    </div>
  </SectorLayout>;
}
