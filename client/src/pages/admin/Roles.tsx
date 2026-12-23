import { businessSelection, isBusinessModule, roleScopeRules, stringArray } from "./businessScope";
import { useMemo, useState } from "react";
import { AlertCircle, Boxes, Copy, KeyRound, Loader2, PencilLine, Plus, RefreshCw, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { ModuleCode } from "@shared/enterprise-modules";

const AVAILABLE_MODULES = [
  "dashboard", "fleet", "tracking", "locations", "manufacturing", "retail", "inventory", "purchasing",
  "monitoring", "accounting", "projects", "hr", "documents", "crm", "warehouse", "analytics",
  "ai_services", "ai_services_prepare", "ai_services_execute", "ai_services_approve", "alerts",
  "integrations", "notifications", "reports", "settings", "admin",
] as const;

const PERMISSION_LABELS: Partial<Record<(typeof AVAILABLE_MODULES)[number], string>> = {
  ai_services: "الخدمات الذكية — رأي واقتراح",
  ai_services_prepare: "الخدمات الذكية — تجهيز",
  ai_services_execute: "الخدمات الذكية — طلب تنفيذ",
  ai_services_approve: "الخدمات الذكية — اعتماد أثر خارجي",
};

const PERMISSION_MODULE: Partial<Record<(typeof AVAILABLE_MODULES)[number], ModuleCode>> = {
  fleet: "logistics",
  tracking: "logistics",
  warehouse: "inventory",
  projects: "construction",
  notifications: "alerts",
  ai_services_prepare: "ai_services",
  ai_services_execute: "ai_services",
  ai_services_approve: "ai_services",
};

type RoleTemplate = {
  template_id: string;
  role_key: string;
  display_name: string;
  permissions: unknown;
  scope_rules: unknown;
  is_system_template: boolean;
  is_enabled: boolean;
  disabled_at: string | null;
};

function errorText(error: unknown): string {
  return error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message ?? "تعذر إكمال العملية") : "تعذر إكمال العملية";
}

export default function Roles() {
  const utils = trpc.useUtils();
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1, staleTime: 30_000 });
  const templatesQuery = trpc.businessOnboarding.listRoleTemplates.useQuery(undefined, { retry: 1 });
  const seedMutation = trpc.businessOnboarding.seedRoleTemplates.useMutation();
  const createMutation = trpc.businessOnboarding.createCustomRole.useMutation();
  const updateMutation = trpc.businessOnboarding.updateCustomRole.useMutation();
  const disableMutation = trpc.businessOnboarding.disableRoleTemplate.useMutation();
  const [roleKey, setRoleKey] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(["dashboard"]);
  const [editing, setEditing] = useState<RoleTemplate | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const allTemplates = (templatesQuery.data ?? []) as RoleTemplate[];
  const activePermissions = (modulesQuery.data?.access.permissions ?? []).filter(key =>
    key === "*" || (AVAILABLE_MODULES as readonly string[]).includes(key),
  );
  const enabledModules = useMemo(() => (modulesQuery.data?.enabledModules ?? []).filter(isBusinessModule), [modulesQuery.data]);
  const visiblePermissions = useMemo(() => {
    const enabled = new Set(enabledModules);
    return AVAILABLE_MODULES.filter((permission) => enabled.has((PERMISSION_MODULE[permission] ?? permission) as ModuleCode));
  }, [enabledModules]);
  const permissionsForTemplate = (value: unknown) => businessSelection(visiblePermissions, stringArray(value));
  const templates = allTemplates.filter(template => permissionsForTemplate(template.permissions).length > 0);

  const refresh = async () => {
    await Promise.all([utils.businessOnboarding.listRoleTemplates.invalidate(), utils.modules.current.invalidate()]);
  };

  const resetForm = () => {
    setEditing(null);
    setRoleKey("");
    setDisplayName("");
    setSelectedPermissions(["dashboard"]);
  };

  const copyIntoForm = (template: RoleTemplate) => {
    setEditing(null);
    setRoleKey(`${template.role_key}_custom`.slice(0, 63));
    setDisplayName(`${template.display_name} — مخصص`);
    setSelectedPermissions(permissionsForTemplate(template.permissions));
    setNotice("تم نسخ القالب إلى نموذج مخصص. اختر رمزاً واسمًا جديدين ثم احفظه داخل مؤسستك.");
  };

  const editTemplate = (template: RoleTemplate) => {
    if (template.is_system_template) {
      copyIntoForm(template);
      return;
    }
    setEditing(template);
    setRoleKey(template.role_key);
    setDisplayName(template.display_name);
    setSelectedPermissions(permissionsForTemplate(template.permissions));
    setNotice("عدّل القالب المخصص ثم احفظ التغيير. لا يمكن تعديل قالب النظام الأصلي؛ انسخه أولاً.");
  };

  const save = async () => {
    setNotice(null);
    if (!/^[a-z][a-z0-9_]{1,62}$/.test(roleKey)) {
      setNotice("رمز الدور يجب أن يبدأ بحرف إنجليزي صغير ويحتوي حروفاً وأرقاماً وشرطة سفلية فقط.");
      return;
    }
    const chosen = businessSelection(visiblePermissions, selectedPermissions);
    if (displayName.trim().length < 2 || chosen.length === 0) {
      setNotice("أدخل اسم الدور واختر صلاحية واحدة على الأقل.");
      return;
    }
    try {
      if (editing) {
        const original = allTemplates.find(template => template.template_id === editing.template_id);
        if (!original || original.is_system_template) throw new Error("أعد تحميل القالب قبل حفظ التعديل.");
        await updateMutation.mutateAsync({
          templateId: original.template_id,
          displayName: displayName.trim(),
          permissions: businessSelection(visiblePermissions, chosen, stringArray(original.permissions)) as typeof AVAILABLE_MODULES[number][],
          scopeRules: roleScopeRules(original.scope_rules),
        });
        setNotice("تم تحديث القالب المخصص وسُجل الإجراء في تدقيق المؤسسة.");
      } else {
        await createMutation.mutateAsync({ roleKey, displayName: displayName.trim(), permissions: chosen as typeof AVAILABLE_MODULES[number][], scopeRules: {} });
        setNotice("تم إنشاء القالب المخصص داخل مؤسستك.");
      }
      resetForm();
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const disable = async (template: RoleTemplate) => {
    setNotice(null);
    try {
      await disableMutation.mutateAsync({ templateId: template.template_id });
      setNotice("تم تعطيل القالب دون حذف سجله التاريخي.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const togglePermission = (permission: string) => {
    setSelectedPermissions((current) => current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission]);
  };

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold text-foreground"><ShieldCheck className="h-6 w-6 text-primary" />الأدوار والصلاحيات</h1><p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">قوالب جاهزة داخل مؤسستك مع صلاحيات خادمية مقيدة. مالك المؤسسة لا يصبح مالك منصة HRB، ولا يوجد حذف نهائي للقوالب.</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => { void templatesQuery.refetch(); void modulesQuery.refetch(); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"><RefreshCw className={`h-4 w-4 ${templatesQuery.isFetching || modulesQuery.isFetching ? "animate-spin" : ""}`} />تحديث</button><button type="button" disabled={seedMutation.isPending} onClick={() => { void seedMutation.mutateAsync().then(async () => { setNotice("تم تجهيز قوالب الأدوار القياسية للمستأجر الحالي."); await refresh(); }).catch((error) => setNotice(errorText(error))); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">{seedMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Boxes className="h-4 w-4" />}تجهيز القوالب</button></div>
      </header>

      {notice && <section className="rounded-xl border border-border bg-muted/40 p-3 text-sm leading-6 text-foreground">{notice}</section>}

      <section className="grid gap-3 md:grid-cols-3">
        <article className="rounded-2xl border border-border bg-card p-5"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-3 text-xs text-muted-foreground">الدور الفعال</p><p className="mt-1 text-xl font-bold text-foreground">{modulesQuery.data?.access.role ?? "—"}</p></article>
        <article className="rounded-2xl border border-border bg-card p-5"><KeyRound className="h-5 w-5 text-amber-700" /><p className="mt-3 text-xs text-muted-foreground">صلاحيات الجلسة</p><p className="mt-1 text-xl font-bold text-foreground">{activePermissions.length}</p></article>
        <article className="rounded-2xl border border-border bg-card p-5"><UserRound className="h-5 w-5 text-blue-700" /><p className="mt-3 text-xs text-muted-foreground">الوحدات المفعلة</p><p className="mt-1 text-xl font-bold text-foreground">{enabledModules.length}</p></article>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-foreground">{editing ? "تعديل قالب مخصص" : "إنشاء قالب مخصص"}</h2><p className="mt-1 text-sm text-muted-foreground">صلاحيات الخدمات الذكية منفصلة: الاستخدام، التجهيز، طلب التنفيذ، واعتماد الأثر الخارجي. لا يمنح أحدها الآخر تلقائياً.</p></div>{editing ? <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><XCircle className="h-4 w-4" />إلغاء التعديل</button> : null}</div>
        <div className="mt-4 grid gap-3 md:grid-cols-2"><label className="text-sm font-medium text-foreground">رمز الدور<input value={roleKey} disabled={Boolean(editing)} onChange={(event) => setRoleKey(event.target.value.toLowerCase())} placeholder="warehouse_supervisor" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 disabled:opacity-60" /></label><label className="text-sm font-medium text-foreground">اسم العرض<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="مشرف المستودع" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{visiblePermissions.map((permission) => <label key={permission} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><input type="checkbox" checked={selectedPermissions.includes(permission)} onChange={() => togglePermission(permission)} /><span>{PERMISSION_LABELS[permission] ?? permission}</span></label>)}</div>
        <button type="button" disabled={createMutation.isPending || updateMutation.isPending} onClick={() => void save()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{createMutation.isPending || updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{editing ? "حفظ التعديل" : "إنشاء الدور"}</button>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><h2 className="font-bold text-foreground">القوالب المتاحة</h2>{templatesQuery.isLoading ? <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />تحميل القوالب</div> : templatesQuery.isError ? <div className="mt-4 flex items-center gap-2 text-sm text-red-700"><AlertCircle className="h-4 w-4" />{templatesQuery.error.message}</div> : templates.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">لا توجد قوالب بعد. جهّز القوالب القياسية أو أنشئ قالباً مخصصاً.</p> : <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{templates.map((template) => { const permissions = permissionsForTemplate(template.permissions); const disabled = !template.is_enabled || Boolean(template.disabled_at); const canDisable = permissions.length === stringArray(template.permissions).length; return <article key={template.template_id} className={`rounded-xl border p-4 ${disabled ? "border-slate-200 bg-slate-50 opacity-70" : "border-border bg-background"}`}><div className="flex items-start justify-between gap-2"><div><h3 className="font-bold text-foreground">{template.display_name}</h3><p className="mt-1 font-mono text-xs text-muted-foreground">{template.role_key}</p></div><span className="rounded-full bg-muted px-2 py-1 text-xs">{template.is_system_template ? "قالب جاهز" : "مخصص"}</span></div><div className="mt-3 flex flex-wrap gap-1">{permissions.map((permission) => <span key={permission} className="rounded bg-primary/10 px-2 py-1 text-xs text-primary">{PERMISSION_LABELS[permission as keyof typeof PERMISSION_LABELS] ?? permission}</span>)}</div><div className="mt-4 flex flex-wrap gap-2">{!disabled ? <><button type="button" onClick={() => copyIntoForm(template)} className="inline-flex items-center gap-1 text-sm text-blue-700"><Copy className="h-4 w-4" />نسخ</button><button type="button" onClick={() => editTemplate(template)} className="inline-flex items-center gap-1 text-sm text-slate-700"><PencilLine className="h-4 w-4" />{template.is_system_template ? "تخصيص" : "تعديل"}</button>{canDisable && <button type="button" disabled={disableMutation.isPending} onClick={() => void disable(template)} className="text-sm text-red-700">تعطيل</button>}</> : <span className="text-sm text-slate-500">معطّل — محفوظ للتدقيق</span>}</div></article>; })}</div>}</section>
    </main>
  );
}
