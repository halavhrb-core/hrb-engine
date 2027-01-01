import { useState } from "react";
import { AlertCircle, Building2, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function Users() {
  const sessionQuery = trpc.auth.me.useQuery(undefined, { retry: false });
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1, staleTime: 30_000 });

  const user = sessionQuery.data;
  const tenant = modulesQuery.data?.tenant;
  const isLoading = sessionQuery.isLoading || modulesQuery.isLoading;
  const error = sessionQuery.error ?? modulesQuery.error;

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <UserRound className="h-6 w-6 text-primary" />
            المستخدمون والهوية الحالية
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            تحقّق من الحساب والمؤسسة قبل مراجعة وصول العملاء إلى فواتيرهم وشحناتهم.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void sessionQuery.refetch();
            void modulesQuery.refetch();
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
        >
          <RefreshCw className={`h-4 w-4 ${sessionQuery.isFetching || modulesQuery.isFetching ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر التحقق من الهوية الحالية</p>
          <p className="mt-1 text-sm text-red-600">{error.message}</p>
        </div>
      ) : isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2].map(item => <div key={item} className="h-40 animate-pulse rounded-2xl border border-border bg-card" />)}
        </div>
      ) : !user ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-amber-600" />
          <p className="font-semibold text-amber-800">لا توجد جلسة مستخدم صالحة</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground">الحساب الحالي</p>
            <h2 className="mt-1 text-lg font-bold text-foreground">{user.name || user.email || "مستخدم HRB"}</h2>
            {user.email && <p className="mt-1 text-sm text-muted-foreground" dir="ltr">{user.email}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{user.role}</span>
              {user.status && (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
                  {user.status === "active" ? "نشط" : user.status}
                </span>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 text-blue-700">
              <Building2 className="h-5 w-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground">المؤسسة المرتبطة</p>
            <h2 className="mt-1 text-lg font-bold text-foreground">{tenant?.name || "غير متاحة"}</h2>
            {tenant?.code && <p className="mt-1 font-mono text-xs text-muted-foreground">{tenant.code}</p>}
            <p className="mt-4 text-sm text-muted-foreground">
              الحزمة: <span className="font-semibold text-foreground">{tenant?.plan || "—"}</span>
            </p>
          </section>
        </div>
      )}

      {!error && !isLoading && user && tenant && user.role === "admin" && !user.isPlatformOwner &&
        modulesQuery.data?.access.shell === "TENANT_ADMIN" && tenant.status === "active" &&
        user.tenantId === tenant.id && tenant.id !== "platform" ? (
          <PortalLinks key={JSON.stringify([tenant.id, user.id])} tenantId={tenant.id} name={tenant.name}
            actorId={user.id} owner={["owner", "business_owner"].includes(user.tenantRole?.trim().toLowerCase() || "")} />
        ) : null}

      <p className="rounded-xl border p-4 text-sm leading-6 text-muted-foreground">
        إدارة روابط بوابة العملاء منفصلة عن إنشاء حسابات المنصة وتعطيلها وعن تعديل أدوار الموظفين.
      </p>
    </div>
  );
}

type PortalLink = {
  id: number;
  customerId: number;
  userId: number;
  customerName: string | null;
  accessState: string;
  updatedAt: number;
  grantedAt: unknown;
  revokedAt: unknown;
};

function nextPortalState(link: PortalLink, all: PortalLink[], actorId: number) {
  if (link.userId === actorId || !Number.isSafeInteger(link.id) || link.id < 1) return null;
  if (link.accessState === "ACTIVE") return "SUSPENDED" as const;
  if (link.accessState !== "SUSPENDED") return null;
  if (all.some(item => item.userId === link.userId && item.accessState === "ACTIVE")) return null;
  return "ACTIVE" as const;
}

function samePortalLink(a: PortalLink, b: PortalLink) {
  return a.id === b.id && a.customerId === b.customerId && a.userId === b.userId &&
    a.updatedAt === b.updatedAt && a.accessState === b.accessState && a.customerName === b.customerName &&
    String(a.grantedAt) === String(b.grantedAt) && String(a.revokedAt) === String(b.revokedAt);
}

function PortalLinks({ tenantId, name, actorId, owner }: {
  tenantId: string; name: string | null; actorId: number; owner: boolean;
}) {
  const { client } = trpc.useUtils();
  const [links, setLinks] = useState<PortalLink[] | null>(null);
  const [members, setMembers] = useState<string[] | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [memberError, setMemberError] = useState(false);

  // Read directly instead of reusing an unscoped cached list after a tenant switch.
  async function checkSession() {
    const me = await client.auth.me.query();
    if (!me || me.id !== actorId || me.tenantId !== tenantId || me.role !== "admin" || me.isPlatformOwner) {
      throw new Error("SCOPE_CHANGED");
    }
  }
  async function refresh(link?: PortalLink) {
    if (busy) return;
    const target = link && links ? nextPortalState(link, links, actorId) : null;
    if (link) {
      if (!target) return;
      const action = target === "ACTIVE" ? "استئناف عرض الفواتير والشحنات" : "إيقاف عرض الفواتير والشحنات";
      if (!window.confirm([action, "المؤسسة " + name + " (" + tenantId + ")",
        "العميل " + link.customerName + " (" + link.customerId + ")",
        "حساب المستفيد رقم " + link.userId, "هل تؤكد تغيير هذا الرابط فقط؟"].join("\n"))) return;
    }
    setBusy(true);
    setNotice("");
    setMembers(null);
    setMemberError(false);
    setLinks(null);
    try {
      await checkSession();
      let current = await client.externalCustomerAccess.list.query();
      if (link && target) {
        const found = current.find(item => samePortalLink(item, link));
        if (!found || nextPortalState(found, current, actorId) !== target) {
          setNotice("تغيّر الرابط أو نطاقه. راجع القائمة المحدثة قبل أي إجراء.");
        } else {
          await checkSession();
          await client.externalCustomerAccess.setState.mutate({ id: found.id, state: target, expectedUpdatedAt: found.updatedAt });
          current = await client.externalCustomerAccess.list.query();
          const confirmed = current.some(item => item.id === found.id && item.userId === found.userId &&
            item.customerId === found.customerId && item.accessState === target);
          setNotice(confirmed ? (target === "ACTIVE" ? "تأكّد استئناف الربط." : "تأكّد إيقاف الربط.") : "تعذّر تأكيد التغيير. حدّث القائمة.");
        }
      }
      if (owner) {
        try {
          const active = await client.retailOperationalControls.listTenantMembers.query();
          setMembers(active.map(member => String(member.name || "عضو دون اسم")));
        } catch { setMemberError(true); }
      }
      await checkSession();
      setLinks(current);
    } catch {
      setMembers(null);
      setLinks(null);
      setNotice("تعذر تأكيد النطاق أو حالة الروابط. تحقّق من الجلسة وحدّث القائمة.");
    } finally { setBusy(false); }
  }
  const visible = links?.filter(item => [item.customerName, item.customerId, item.userId].some(
    value => String(value ?? "").toLowerCase().includes(filter.trim().toLowerCase())
  )) ?? [];
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">روابط بوابة العملاء</h2>
        <button type="button" disabled={busy} onClick={() => void refresh()}
          className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50">
          {busy ? "جارٍ التحقق…" : links ? "تحديث الروابط" : "عرض روابط المؤسسة"}
        </button>
      </div>
      <p className="text-sm text-muted-foreground">التعليق يوقف وصول المستفيد إلى بيانات العميل عبر البوابة فقط. لا يمكن استئناف رابط ملغى أو استئناف رابط لحساب مرتبط حاليًا بعميل آخر.</p>
      {notice && <p role="status">{notice}</p>}
      {links && (
        <>
          <input type="search" value={filter} onChange={e => setFilter(e.target.value)}
            placeholder="اسم العميل أو رقم العميل أو الحساب" aria-label="بحث في روابط البوابة"
            className="min-h-11 w-full rounded-xl border bg-background px-3" />
          {visible.length === 0 && <p>لا توجد روابط مطابقة.</p>}
          {visible.map(link => {
            const target = nextPortalState(link, links, actorId);
            const label = link.accessState === "ACTIVE" ? "نشط" : link.accessState === "SUSPENDED" ? "معلّق" :
              link.accessState === "REVOKED" ? "ملغى" : "غير متحقق";
            return (
              <article key={link.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                <div>
                  <h3 className="font-semibold">{link.customerName || "عميل دون اسم"} · {link.customerId}</h3>
                  <p className="text-sm">حساب المستفيد {link.userId} · الرابط {label}</p>
                </div>
                {target && <button type="button" disabled={busy} onClick={() => void refresh(link)}
                  className="min-h-11 rounded-xl border px-4 text-sm">
                  {target === "ACTIVE" ? "استئناف الربط" : "تعليق الربط"}
                </button>}
              </article>
            );
          })}
          {owner && members && <details className="rounded-xl border p-4">
            <summary className="cursor-pointer">أعضاء المؤسسة النشطون ({members.length}) · للعرض فقط</summary>
            <ul className="mt-3 space-y-1">{members.map((member, index) => <li key={index}>{member}</li>)}</ul>
          </details>}
          {owner && memberError && <p>تعذّر عرض أعضاء المؤسسة.</p>}
        </>
      )}
    </section>
  );
}
