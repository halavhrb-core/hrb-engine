import { businessSelection, isBusinessModule } from "./businessScope";
import { useEffect, useMemo, useState } from "react";
import { Building2, Check, Loader2, LockKeyhole, PackageCheck, Save } from "lucide-react";
import type { ModuleCode, ModuleKind } from "@shared/enterprise-modules";
import { useSearchParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";

const KIND_LABELS: Record<ModuleKind, string> = {
  core: "النواة المشتركة",
  sector: "إضافات العمل",
  service: "الخدمات المساندة",
};

export default function ModuleManagement() {
  const utils = trpc.useUtils();
  const [searchParams] = useSearchParams();
  const requestedTenant = searchParams.get("tenantId");
  const currentQuery = trpc.modules.current.useQuery(undefined, { staleTime: 30_000, retry: 1 });
  const tenantListQuery = trpc.modules.listTenants.useQuery(undefined, { staleTime: 30_000, retry: 1 });
  // The tenant key is varchar(64) in the deployed database — values such as
// 'burq-ghaith'. Holding it as a number here is the client half of the defect that
// made modules.ts reject every request with FORBIDDEN.
  const [tenantId, setTenantId] = useState<string | null>(requestedTenant);
  const tenantConfigQuery = trpc.modules.tenantConfig.useQuery(
    { tenantId: tenantId ?? "" },
    { enabled: tenantId !== null, staleTime: 30_000, retry: 1 },
  );
  const updateMutation = trpc.modules.setEnabledModules.useMutation();
  const [selected, setSelected] = useState<Set<ModuleCode>>(new Set());
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (tenantId !== null || !tenantListQuery.data?.length) return;
    const currentTenantId = currentQuery.data?.tenant.id;
    const initialTenant = tenantListQuery.data.find(tenant => tenant.id === currentTenantId)
      ;
    if (initialTenant) setTenantId(initialTenant.id);
  }, [currentQuery.data, tenantId, tenantListQuery.data]);

  useEffect(() => {
    if (!tenantConfigQuery.data) return;
    setSelected(new Set(tenantConfigQuery.data.enabledModules.filter(isBusinessModule)));
    setSaved(false);
  }, [tenantConfigQuery.data]);

  const config = tenantConfigQuery.data;
  const selectedTenant = tenantListQuery.data?.find(tenant => tenant.id === tenantId);
  const groups = useMemo(() => {
    const catalog = (config?.catalog ?? []).filter(module => isBusinessModule(module.id));
    return (["core", "sector", "service"] as const).map(kind => ({
      kind,
      modules: catalog.filter(module => module.kind === kind),
    }));
  }, [config]);

  const toggle = (moduleCode: ModuleCode, kind: ModuleKind) => {
    if (kind === "core" || !isBusinessModule(moduleCode)) return;
    setSaved(false);
    setSelected(current => {
      const next = new Set(current);
      if (next.has(moduleCode)) next.delete(moduleCode);
      else next.add(moduleCode);
      return next;
    });
  };

  const save = async () => {
    if (tenantId === null || !config || tenantId !== config.tenant.id) return;
    setSaved(false);
    const result = await updateMutation.mutateAsync({
      tenantId,
      enabledModules: businessSelection(
        groups.flatMap(group => group.modules.map(module => module.id)),
        Array.from(selected), config.enabledModules,
      ),
    });
    setSelected(new Set(result.enabledModules.filter(isBusinessModule)));
    await Promise.all([
      utils.modules.current.invalidate(),
      utils.modules.listTenants.invalidate(),
      utils.modules.tenantConfig.invalidate({ tenantId }),
    ]);
    setSaved(true);
  };

  const loading = currentQuery.isLoading
    || tenantListQuery.isLoading
    || (tenantId !== null && tenantConfigQuery.isLoading);
  const failed = currentQuery.isError || tenantListQuery.isError || tenantConfigQuery.isError;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (failed) {
    return (
      <div className="p-6" dir="rtl">
        <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-800">تعذر تحميل إعدادات الخدمات</h1>
          <p className="mt-2 text-sm text-red-600">لم يتم إجراء أي تغيير على أي مؤسسة.</p>
          <button
            type="button"
            onClick={() => {
              currentQuery.refetch();
              tenantListQuery.refetch();
              if (tenantId !== null) tenantConfigQuery.refetch();
            }}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!tenantListQuery.data?.length) {
    return (
      <div className="p-6" dir="rtl">
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <Building2 className="mx-auto h-8 w-8 text-gray-400" />
          <h1 className="mt-3 font-bold text-gray-900">لا توجد مؤسسات مسجلة</h1>
          <p className="mt-1 text-sm text-gray-500">أضف مؤسسة أولًا قبل تخصيص خدماتها.</p>
        </div>
      </div>
    );
  }

  if (tenantId === null) {
    return <div dir="rtl" className="space-y-3 p-6"><h1 className="text-xl font-bold">اختر المؤسسة التي تريد إعدادها</h1>{tenantListQuery.data.map(tenant => <button key={tenant.id} type="button" onClick={() => setTenantId(tenant.id)} className="block min-h-11 w-full rounded-xl border p-3 text-right">{tenant.name}</button>)}</div>;
  }
  if (!config) return <p dir="rtl" className="p-6">تعذر قراءة المؤسسة المختارة.</p>;

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <header className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <PackageCheck className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-500">إدارة الخدمات والحزم</p>
            <h1 className="truncate text-xl font-bold text-gray-900">{config.tenant.name}</h1>
            <p className="mt-1 text-sm text-gray-500">
              تُبنى قائمة كل مؤسسة ومساراتها من هذه الإعدادات، ثم تُطبق صلاحيات مستخدميها بصورة مستقلة.
            </p>
          </div>
          <div className="rounded-xl bg-gray-50 px-4 py-3 text-center">
            <p className="text-2xl font-bold text-gray-900">{selected.size}</p>
            <p className="text-xs text-gray-500">وحدة مختارة</p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <label htmlFor="tenant-module-selector" className="mb-2 block text-sm font-semibold text-gray-800">
          المؤسسة المراد تخصيصها
        </label>
        <select
          id="tenant-module-selector"
          value={tenantId ?? ""}
          onChange={event => {
            setTenantId(event.target.value);
            setSaved(false);
          }}
          disabled={updateMutation.isPending}
          className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          {tenantListQuery.data.map(tenant => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name} — {tenant.code} — {tenant.status}
            </option>
          ))}
        </select>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
          <span className="rounded-full bg-gray-100 px-3 py-1">الخطة: {selectedTenant?.plan ?? "—"}</span>
          <span className="rounded-full bg-gray-100 px-3 py-1">الحالة: {selectedTenant?.status ?? "—"}</span>
          <span className="rounded-full bg-gray-100 px-3 py-1">الرمز: {selectedTenant?.code ?? "—"}</span>
        </div>
      </section>

      {groups.map(group => (
        <section key={group.kind} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-gray-900">{KIND_LABELS[group.kind]}</h2>
              <p className="mt-1 text-xs text-gray-500">
                {group.kind === "core"
                  ? "مكونات ERP المشتركة ثابتة ولا تُعطل على مستوى المؤسسة."
                  : "يمكن تفعيل هذه الخدمات أو تعطيلها دون حذف بياناتها."}
              </p>
            </div>
            {group.kind === "core" && <LockKeyhole className="h-5 w-5 text-gray-400" />}
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {group.modules.map(module => {
              const active = selected.has(module.id);
              const locked = group.kind === "core";
              return (
                <button
                  key={module.id}
                  type="button"
                  disabled={locked || updateMutation.isPending}
                  onClick={() => toggle(module.id, group.kind)}
                  className={`rounded-xl border p-4 text-right transition-colors ${
                    active
                      ? "border-blue-200 bg-blue-50"
                      : "border-gray-200 bg-white hover:border-gray-300"
                  } ${locked ? "cursor-default" : "cursor-pointer"}`}
                  aria-pressed={active}
                >
                  <div className="flex items-start gap-3">
                    <span className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${active ? "bg-blue-600 text-white" : "border border-gray-300 text-transparent"}`}>
                      <Check className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block font-semibold text-gray-900">{module.labelAr}</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-500">{module.descriptionAr}</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {updateMutation.isError && (
        <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          فشل حفظ إعدادات الخدمات. لم تُحذف أي بيانات، ويمكن إعادة المحاولة.
        </div>
      )}
      {saved && !updateMutation.isError && (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
          تم حفظ الخدمات وتحديث إعدادات {config.tenant.name}.
        </div>
      )}

      <div className="sticky bottom-4 flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={updateMutation.isPending || tenantConfigQuery.isFetching}
          className="flex items-center gap-2 rounded-xl bg-[#0052FF] px-5 py-3 text-sm font-bold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-60"
        >
          {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          حفظ إعدادات المؤسسة
        </button>
      </div>
    </div>
  );
}
