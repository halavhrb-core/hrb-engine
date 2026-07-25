import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, LockKeyhole, PackageCheck, Save } from "lucide-react";
import type { ModuleCode, ModuleKind } from "@shared/enterprise-modules";
import { trpc } from "@/lib/trpc";

const KIND_LABELS: Record<ModuleKind, string> = {
  core: "النواة المشتركة",
  sector: "الحزم القطاعية",
  service: "الخدمات المساندة",
};

export default function ModuleManagement() {
  const utils = trpc.useUtils();
  const modulesQuery = trpc.modules.current.useQuery(undefined, { staleTime: 30_000, retry: 1 });
  const updateMutation = trpc.modules.setEnabledModules.useMutation({
    onSuccess: async () => {
      await utils.modules.current.invalidate();
    },
  });
  const [selected, setSelected] = useState<Set<ModuleCode>>(new Set());
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!modulesQuery.data) return;
    setSelected(new Set(modulesQuery.data.enabledModules));
  }, [modulesQuery.data]);

  const groups = useMemo(() => {
    const catalog = modulesQuery.data?.catalog ?? [];
    return (["core", "sector", "service"] as const).map(kind => ({
      kind,
      modules: catalog.filter(module => module.kind === kind),
    }));
  }, [modulesQuery.data]);

  const toggle = (moduleCode: ModuleCode, kind: ModuleKind) => {
    if (kind === "core") return;
    setSaved(false);
    setSelected(current => {
      const next = new Set(current);
      if (next.has(moduleCode)) next.delete(moduleCode);
      else next.add(moduleCode);
      return next;
    });
  };

  const save = async () => {
    setSaved(false);
    await updateMutation.mutateAsync({ enabledModules: Array.from(selected) });
    setSaved(true);
  };

  if (modulesQuery.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (modulesQuery.isError || !modulesQuery.data) {
    return (
      <div className="p-6" dir="rtl">
        <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-800">تعذر تحميل إعدادات الحزم</h1>
          <p className="mt-2 text-sm text-red-600">لم يتم إجراء أي تغيير على المؤسسة.</p>
          <button
            type="button"
            onClick={() => modulesQuery.refetch()}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <header className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <PackageCheck className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <p className="text-xs text-gray-500">إدارة القطاعات والحزم</p>
            <h1 className="text-xl font-bold text-gray-900">{modulesQuery.data.tenant.name}</h1>
            <p className="mt-1 text-sm text-gray-500">
              تُبنى القائمة والمسارات من هذه الإعدادات مع تطبيق صلاحيات المستخدم بصورة مستقلة.
            </p>
          </div>
          <div className="rounded-xl bg-gray-50 px-4 py-3 text-center">
            <p className="text-2xl font-bold text-gray-900">{selected.size}</p>
            <p className="text-xs text-gray-500">وحدة مختارة</p>
          </div>
        </div>
      </header>

      {groups.map(group => (
        <section key={group.kind} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-gray-900">{KIND_LABELS[group.kind]}</h2>
              <p className="mt-1 text-xs text-gray-500">
                {group.kind === "core"
                  ? "مكونات ERP المشتركة ثابتة ولا تُعطل على مستوى المؤسسة."
                  : "يمكن تفعيل هذه الحزم أو تعطيلها دون حذف بياناتها."}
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
          فشل حفظ إعدادات الحزم. لم تُحذف أي بيانات، ويمكن إعادة المحاولة.
        </div>
      )}
      {saved && !updateMutation.isError && (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
          تم حفظ الحزم وتحديث القائمة للمؤسسة الحالية.
        </div>
      )}

      <div className="sticky bottom-4 flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={updateMutation.isPending}
          className="flex items-center gap-2 rounded-xl bg-[#0052FF] px-5 py-3 text-sm font-bold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-60"
        >
          {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          حفظ إعدادات الحزم
        </button>
      </div>
    </div>
  );
}
