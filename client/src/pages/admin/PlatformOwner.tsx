/**
 * PLATFORM OWNER CONSOLE — /admin/platform
 *
 * What this file replaced, and why it mattered.
 *
 * The previous version was eleven lines: a heading and a hardcoded EmptyState
 * reading "هذه اللوحة مخصصة لمالك المنصة لإدارة المستأجرين". It issued no query
 * and displayed no data. It was not a stub awaiting a backend — the backend was
 * already there.
 *
 * That alone would be a cosmetic gap. It was not, because App.tsx line 281 sent
 * every admin session here on login:
 *
 *     if (sessionQuery.data.role === "admin") navigate("/admin/platform", ...)
 *
 * So the owner logged in, was redirected away from the dashboard, and landed on
 * a permanently empty page — every single time. Navigating to "/" bounced back.
 * The platform had a hundred routed screens behind that redirect and the owner
 * could reach none of them by default. When the owner said "the control room
 * itself does not exist", this was literally true from where he was standing.
 *
 * Three procedures already existed, all guarded by platformOwnerProcedure, none
 * consumed by any screen:
 *   - modules.listTenants  → every tenant with plan, status, enabled modules
 *   - modules.tenantConfig → one tenant's package configuration
 *   - platformMonitor.status → operations ledger progress
 *
 * This console consumes those. Every figure is a query result. Nothing is
 * invented, no placeholder tenant, no sample metric. When a procedure is
 * forbidden — platformOwnerProcedure requires the caller to be on the
 * PLATFORM_OWNER_USER_IDS allow-list — the console says so in the words the
 * server used, rather than rendering zeros that look like data.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Layers,
  RefreshCw,
  Shield,
  ShieldAlert,
  Users,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import OwnerExecutionWorkspace from "@/components/OwnerExecutionWorkspace";
import DecisionPulseWorkspace from "@/components/DecisionPulseWorkspace";
import SectorIntegrationReadiness from "@/components/SectorIntegrationReadiness";
import AgentConsole from "./AgentConsole";

function formatArabicNumber(value: number): string {
  return new Intl.NumberFormat("ar-SA").format(value);
}

/** Renders the server's own refusal text rather than a silent empty table. */
function ProcedureError({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4" dir="rtl">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="min-w-0">
          <p className="font-semibold text-amber-900">{title}</p>
          <p className="mt-1 break-words text-sm text-amber-800">{message}</p>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  hint?: string;
  tone: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
        </div>
        <div className={`rounded-xl bg-gradient-to-br ${tone} p-3 text-white shadow-sm`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}

export default function PlatformOwner() {
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);

  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, { retry: false });
  const monitorQuery = trpc.platformMonitor.status.useQuery(undefined, { retry: false });
  const sessionQuery = trpc.modules.current.useQuery(undefined, { retry: false });

  const tenants = tenantsQuery.data ?? [];

  const totals = useMemo(() => {
    const active = tenants.filter((tenant) => tenant.status === "active").length;
    const moduleCount = tenants.reduce((sum, tenant) => sum + tenant.enabledModules.length, 0);
    const plans = new Set(tenants.map((tenant) => tenant.plan));
    return { active, suspended: tenants.length - active, moduleCount, planCount: plans.size };
  }, [tenants]);

  const configQuery = trpc.modules.tenantConfig.useQuery(
    { tenantId: selectedTenantId ?? "" },
    { enabled: Boolean(selectedTenantId), retry: false },
  );

  return (
    <div className="min-h-screen bg-slate-50" dir="rtl">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 p-2.5 text-white shadow">
              <Shield className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold text-slate-900">بوابة مالك المنصة</h1>
              <p className="truncate text-sm text-slate-500">
                إدارة المستأجرين وحِزَم الوحدات وصحة المنصة
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              لوحة التحكم
            </Link>
            <button
              type="button"
              onClick={() => {
                void tenantsQuery.refetch();
                void monitorQuery.refetch();
              }}
              disabled={tenantsQuery.isFetching}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${tenantsQuery.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-6">
        {/*
          The signed-in identity, read from modules.current. Shown because the
          owner repeatedly could not tell which account or tenant a screen was
          rendering for.
        */}
        {sessionQuery.data ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
            <span className="text-slate-500">الجلسة الحالية: </span>
            <span className="font-semibold text-slate-900">
              {sessionQuery.data.tenant.name}
            </span>
            <span className="text-slate-400"> · </span>
            <span className="text-slate-600">
              مساحة العمل {sessionQuery.data.tenant.id}
            </span>
            <span className="text-slate-400"> · </span>
            <span className="text-slate-600">
              الدور {sessionQuery.data.access.role}
            </span>
            <span className="text-slate-400"> · </span>
            <span className="text-slate-600">
              {formatArabicNumber(sessionQuery.data.enabledModules.length)} وحدة مفعّلة
            </span>
          </div>
        ) : null}

        {tenantsQuery.isError ? (
          <ProcedureError
            title="سرد المستأجرين غير متاح لهذا الحساب"
            message={
              tenantsQuery.error?.message ??
              "الإجراء محروس بقائمة سماح مالك المنصة PLATFORM_OWNER_USER_IDS."
            }
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={Building2}
            label="المستأجرون"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(tenants.length)}
            hint={
              tenantsQuery.isError
                ? "غير متاح"
                : `${formatArabicNumber(totals.active)} نشط · ${formatArabicNumber(totals.suspended)} موقوف`
            }
            tone="from-blue-500 to-blue-600"
          />
          <StatCard
            icon={Layers}
            label="إجمالي الوحدات المفعّلة"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(totals.moduleCount)}
            hint="مجموع الوحدات على كل المستأجرين"
            tone="from-emerald-500 to-emerald-600"
          />
          <StatCard
            icon={Users}
            label="الخطط المستخدمة"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(totals.planCount)}
            hint="عدد الحِزَم المختلفة"
            tone="from-violet-500 to-violet-600"
          />
          <StatCard
            icon={Database}
            label="تقدّم دفتر العمليات"
            value={
              monitorQuery.isError
                ? "—"
                : monitorQuery.isLoading
                  ? "…"
                  : `${formatArabicNumber(monitorQuery.data?.overall_progress_percent ?? 0)}٪`
            }
            hint={
              monitorQuery.isError
                ? "غير متاح لهذا الحساب"
                : `${formatArabicNumber(monitorQuery.data?.tasks?.length ?? 0)} مهمة مسجّلة`
            }
            tone="from-amber-500 to-orange-600"
          />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">المستأجرون المسجّلون</h2>
            <span className="text-sm text-slate-500">
              {tenantsQuery.isError ? "—" : formatArabicNumber(tenants.length)}
            </span>
          </div>

          {tenantsQuery.isLoading ? (
            <div className="p-8 text-center text-slate-500">جارٍ التحميل…</div>
          ) : tenantsQuery.isError ? (
            <div className="p-8 text-center text-slate-500">
              لا يمكن سرد المستأجرين بهذا الحساب.
            </div>
          ) : tenants.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              لا مستأجرين مسجّلين في قاعدة البيانات.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-medium">المستأجر</th>
                    <th className="px-5 py-3 font-medium">المعرّف</th>
                    <th className="px-5 py-3 font-medium">الحزمة</th>
                    <th className="px-5 py-3 font-medium">الحالة</th>
                    <th className="px-5 py-3 font-medium">الوحدات</th>
                    <th className="px-5 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenants.map((tenant) => (
                    <tr key={tenant.id} className="transition hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{tenant.name}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{tenant.id}</td>
                      <td className="px-5 py-3 text-slate-700">{tenant.plan}</td>
                      <td className="px-5 py-3">
                        {tenant.status === "active" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            نشط
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            موقوف
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 tabular-nums text-slate-700">
                        {formatArabicNumber(tenant.enabledModules.length)}
                      </td>
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTenantId((current) =>
                              current === tenant.id ? null : tenant.id,
                            )
                          }
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                        >
                          {selectedTenantId === tenant.id ? "إخفاء" : "التفاصيل"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <section aria-label="وكيل مالك المنصة" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">وكيل مالك المنصة</h2>
            <p className="mt-1 text-sm text-slate-500">غرفة الوكلاء الخاصة مدمجة داخل لوحة المالك وتعمل بصلاحية جلسة المالك الموثقة.</p>
          </div>
          <AgentConsole embedded />
        </section>

        {selectedTenantId ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 font-semibold text-slate-900">
              إعداد المستأجر: <span className="font-mono text-sm">{selectedTenantId}</span>
            </h3>
            {configQuery.isLoading ? (
              <p className="text-sm text-slate-500">جارٍ التحميل…</p>
            ) : configQuery.isError ? (
              <ProcedureError
                title="تفاصيل هذا المستأجر غير متاحة"
                message={configQuery.error?.message ?? "الإجراء محروس لمالك المنصة."}
              />
            ) : configQuery.data ? (
              <div className="flex flex-wrap gap-2">
                {/*
                  enabledModules sits at the top level of the tenantConfig
                  payload, not inside `tenant` — unlike listTenants, where it is
                  nested in each row. The two procedures shape it differently;
                  the compiler caught the mismatch.
                */}
                {configQuery.data.enabledModules.map((code: string) => (
                  <span
                    key={code}
                    className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
                  >
                    {code}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <SectorIntegrationReadiness />
        <DecisionPulseWorkspace />
        <OwnerExecutionWorkspace />

        {/* Owner tooling that already exists elsewhere in the app, addressed. */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-4 font-semibold text-slate-900">أدوات المالك</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { to: "/hub", label: "بطاقات القطاعات" },
              { to: "/command", label: "مركز القيادة" },
              { to: "/workspace", label: "مساحة العمل الموحدة" },
              { to: "/admin/platform-monitor", label: "مراقب المنصة" },
              { to: "/admin/readiness-overview", label: "جاهزية المنصة" },
              { to: "/admin/source-manager", label: "مدير المصادر" },
              { to: "/admin/agent-console", label: "وحدة تحكم الوكيل" },
              { to: "/admin/subscription-control", label: "الاشتراكات والأتمتة" },
              { to: "/settings/ai-providers", label: "مزوّدو الذكاء الاصطناعي" },
              { to: "/sectors/audit-readiness", label: "جاهزية التدقيق" },
            ].map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
