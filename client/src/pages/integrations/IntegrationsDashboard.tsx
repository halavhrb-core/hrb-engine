import ServicePathChooser from "@/components/ServicePathChooser";
import { getFabricService, serviceForProvider } from "@shared/integration-fabric";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { integrationShortcuts } from "@shared/integration-shortcuts";
import { SOCIAL_SERVICE_URLS } from "@shared/social-service-urls";
import CustomerConnectionSetup from "@/components/CustomerConnectionSetup";
import type { IntegrationCatalogEntry } from "@shared/integration-catalog";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Loader2,
  Plug,
  RefreshCw,
  ShieldCheck,
  TimerReset,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type ConnectionStatus =
  | "AUTH_VERIFIED"
  | "ACTIVE"
  | "AWAITING_AUTHORIZATION"
  | "DEGRADED"
  | "AUTH_FAILED"
  | "DISABLED"
  | "NOT_CONFIGURED"
  | "TESTING"
  | "RATE_LIMITED";

const statusStyle: Record<
  ConnectionStatus,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  AUTH_VERIFIED: {
    label: "تفويض متحقق — المزامنة غير مختبرة",
    className: "bg-blue-50 text-blue-700",
    icon: ShieldCheck,
  },
  ACTIVE: {
    label: "راجع آخر فحص للخدمة",
    className: "bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  AWAITING_AUTHORIZATION: {
    label: "بانتظار إكمال التفويض",
    className: "bg-amber-50 text-amber-700",
    icon: TimerReset,
  },
  TESTING: {
    label: "جارٍ الفحص",
    className: "bg-blue-50 text-blue-700",
    icon: RefreshCw,
  },
  DEGRADED: {
    label: "يحتاج مراجعة",
    className: "bg-orange-50 text-orange-700",
    icon: CircleAlert,
  },
  AUTH_FAILED: {
    label: "تعذر التحقق",
    className: "bg-red-50 text-red-700",
    icon: CircleAlert,
  },
  RATE_LIMITED: {
    label: "تجاوز الحد",
    className: "bg-orange-50 text-orange-700",
    icon: CircleAlert,
  },
  DISABLED: {
    label: "غير مفعل",
    className: "bg-slate-100 text-slate-600",
    icon: CircleAlert,
  },
  NOT_CONFIGURED: {
    label: "لم يبدأ الربط",
    className: "bg-slate-100 text-slate-600",
    icon: CircleAlert,
  },
};

export default function IntegrationsDashboard({
  catalogOnly = false,
}: {
  catalogOnly?: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const setupRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const globalCatalog = trpc.integrations.catalog.useQuery(undefined, {
    enabled: catalogOnly,
    retry: 1,
  });
  const centerQuery = trpc.integrations.connectionCenter.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
    enabled: !catalogOnly,
  });
  const microsoftLoginQuery = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    staleTime: 15_000,
    retry: 1,
    enabled: !catalogOnly,
  });
  const fabricQuery = trpc.integrations.serviceCenter.useQuery(undefined, { enabled: !catalogOnly, retry: 1 });
  const beginConnection = trpc.integrations.beginConnection.useMutation();
  const [notice, setNotice] = useState<string | null>(null);

  const connections = useMemo(() => {
    const byType = new Map<
      string,
      { status: string; updated_at: string | Date }
    >();
    for (const item of centerQuery.data?.connections ?? []) {
      byType.set(item.integration_type, {
        status: item.status,
        updated_at: item.updated_at,
      });
    }
    return byType;
  }, [centerQuery.data]);

  const operationalReadiness = useMemo(() => {
    const byConnector = new Map<
      string,
      {
        admissionState: "BLOCKED" | "PREPARED" | "VERIFIED";
        canAcceptOperationalData: boolean;
        canClaimLiveService: boolean;
        nextRequirementAr: string;
      }
    >();
    for (const item of centerQuery.data?.operationalReadiness ?? []) {
      byConnector.set(item.connector, item);
    }
    return byConnector;
  }, [centerQuery.data]);

  useEffect(() => {
    const refreshWhenReturning = () => {
      if (!catalogOnly) {
        centerQuery.refetch();
        fabricQuery.refetch();
        microsoftLoginQuery.refetch();
      }
    };
    window.addEventListener("focus", refreshWhenReturning);
    return () => window.removeEventListener("focus", refreshWhenReturning);
  }, [centerQuery, microsoftLoginQuery, catalogOnly]);

  // The owner directory is a setup reference. Keep every tenant-specific flow
  // and its own authorization state unchanged.
  const catalog = catalogOnly
    ? [...new Map((globalCatalog.data?.catalog ?? []).map(entry => [entry.id, entry] as const)).values()]
    : centerQuery.data?.catalog ?? [];
  const connectorId = searchParams.get("connector");
  const selected = catalog.find((entry) => entry.id === connectorId) ?? null;
  const serviceId = searchParams.get("service") ?? serviceForProvider(connectorId)?.id ?? null;
  const selectedService = serviceId ? getFabricService(serviceId) : undefined;
  const supporting = searchParams.get("supporting") === "1";
  const visibleCatalog = catalog.filter((entry) =>
    (catalogOnly || (selectedService ? selectedService.providerIds.includes(entry.id) : connectorId ? entry.id === connectorId : supporting ? !serviceForProvider(entry.id) : false)) &&
    `${entry.nameAr} ${entry.id} ${entry.descriptionAr}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const selectConnector = (entry: IntegrationCatalogEntry | null) => {
    const next = new URLSearchParams(searchParams);
    if (entry) next.set("connector", entry.id);
    else next.delete("connector");
    setSearchParams(next, { replace: entry === null });
  };

  useEffect(() => {
    if (selected)
      setupRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [selected?.id]);

  const begin = async (integrationId: string) => {
    setNotice(null);
    const result = await beginConnection.mutateAsync({ integrationId });
    let handoffUrl = result.startUrl;
    if (integrationId === "microsoft") {
      const login = await microsoftLoginQuery.refetch();
      handoffUrl = login.data?.enabled ? login.data.url : null;
      if (!handoffUrl) {
        setNotice(
          login.data?.message ??
            "إعداد Microsoft غير مكتمل بعد؛ تم حفظ طلب الربط دون ادعاء نجاح.",
        );
        return;
      }
    }
    if (handoffUrl) {
      window.location.assign(handoffUrl);
      setNotice(
        "فُتحت بوابة التفويض. بعد إكمالها والعودة لهذه الصفحة سيُعاد فحص الحالة تلقائيًا.",
      );
      return;
    }
    setNotice(
      `${result.prerequisiteAr} تم تسجيل طلب الربط وستبقى الحالة بانتظار الفحص الحقيقي.`,
    );
  };

  // Old saved URLs and catalog cards go straight to the first-party action.
  if (catalogOnly && (connectorId === "snapchat" || connectorId === "google_maps"))
    return <Navigate replace to={"/admin/agent-console?connect=" + connectorId} />;
  if (catalogOnly ? globalCatalog.isLoading : centerQuery.isLoading || fabricQuery.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }
  if (
    catalogOnly
      ? globalCatalog.isError || !globalCatalog.data
      : centerQuery.isError || !centerQuery.data || fabricQuery.isError || !fabricQuery.data
  ) {
    return (
      <div className="p-6" dir="rtl">
        <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center text-red-800">
          تعذر قراءة حالة التكاملات بأمان. لم يتم فتح أي موصل.
          <button
            type="button"
            onClick={() =>
              catalogOnly ? globalCatalog.refetch() : Promise.all([centerQuery.refetch(), fabricQuery.refetch()])
            }
            className="mx-auto mt-4 block rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
          >
            إعادة الفحص
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="rounded-2xl border border-blue-100 bg-gradient-to-l from-blue-50 to-white p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Plug className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-950">
              {catalogOnly ? "مركز الربط والتكامل" : "تشغيل خدمات المؤسسة"}
            </h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {catalogOnly
                ? "اربط بريدك وملفاتك من حسابات إلياس. ولإعداد خدمات مؤسسة، اختر الخدمة من الدليل أدناه."
                : "اختر خدمتك، ثم اربط الموجود أو ابدأ من HRB. تبقى أعمال مؤسستك في مكان واحد."}
            </p>
          </div>
        </div>
      </header>

      {catalogOnly && <section aria-label="خدمات إدارة المنصة" className="space-y-3">
        <Link to="/admin/agent-console?connect=components"
          className="block rounded-xl border border-teal-200 bg-teal-50 p-4 text-slate-950">
          <strong>المكوّنات والربط في إلياس</strong>
          <p className="mt-1 text-sm leading-6 text-slate-700">افتح البريد والملفات، أو اختر نقطة على الخريطة لإضافتها إلى مسودة إلياس.</p>
        </Link>
        <details className="rounded-xl border bg-white px-4 text-slate-950">
          <summary className="cursor-pointer py-3 font-semibold">أدوات إدارة المنصة</summary>
          <div className="grid gap-3 pb-3 sm:grid-cols-2 lg:grid-cols-5">
            {integrationShortcuts(catalogOnly).map(shortcut => (
              <Link key={shortcut.path} to={shortcut.path} className="rounded-xl border p-4">
                <strong>{shortcut.title}</strong>
                <p className="mt-2 text-sm text-slate-600">{shortcut.description}</p>
              </Link>
            ))}
          </div>
        </details>
        <h2 className="pt-2 text-lg font-bold">دليل خدمات المؤسسة</h2>
      </section>}
      {!catalogOnly && <ServicePathChooser key={selectedService?.id ?? "all"} services={fabricQuery.data ?? []}
        selectedId={serviceId} catalog={catalog}
        onSelect={id => { const next = new URLSearchParams(searchParams); next.set("service", id); next.delete("connector"); next.delete("supporting"); setSearchParams(next); }}
        onOpenProvider={selectConnector}
        onNativeSelected={() => selectConnector(null)}
        onRefresh={() => fabricQuery.refetch()} />}
      {!catalogOnly && !selectedService && !connectorId && <button type="button"
        onClick={() => { const next = new URLSearchParams(searchParams); next.set("supporting", supporting ? "0" : "1"); setSearchParams(next); }}
        className="min-h-11 rounded-xl border px-4 text-sm font-bold text-blue-700">إعدادات الهوية والخدمات المساندة</button>}
      {!catalogOnly && serviceId && !selectedService && <p role="alert">الخدمة المطلوبة غير موجودة. اختر خدمة من القائمة.</p>}
      {connectorId && !selected && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"
        >
          خدمة الربط المطلوبة غير موجودة. اختر خدمة من القائمة.
          <button
            type="button"
            onClick={() => selectConnector(null)}
            className="mr-3 font-bold text-blue-700"
          >
            إغلاق الطلب
          </button>
        </p>
      )}
      {selected && (
        <div ref={setupRef} className="scroll-mt-4">
          <CustomerConnectionSetup
            key={selected.id}
            entry={selected}
            catalogOnly={catalogOnly}
            onClose={() => selectConnector(null)}
          />
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
          <ShieldCheck className="ml-2 inline h-4 w-4" />
          {notice}
        </div>
      )}
      {beginConnection.isError && (
        <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
          تعذر بدء الربط. لم يتم حفظ أي سر أو تفعيل خدمة بصورة وهمية.
        </div>
      )}

      {!(catalogOnly && selected) && <>
      {(catalogOnly || selectedService || connectorId || supporting) && <label className="block text-sm font-bold">
        {catalogOnly ? "ابحث عن جهة أو خدمة" : "البحث عن مصدر داخل الخدمة"}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="اسم النظام أو المصدر…"
          className="mt-2 w-full rounded-xl border p-3"
        />
      </label>}
      <div className="grid gap-3 lg:grid-cols-2">
        {visibleCatalog.map((adapter) => {
          const connection = connections.get(adapter.id);
          const serviceUrl = SOCIAL_SERVICE_URLS[adapter.id];
          const readiness = operationalReadiness.get(adapter.id);
          if (catalogOnly && (adapter.id === "snapchat" || adapter.id === "google_maps")) {
            const snap = adapter.id === "snapchat";
            return <Link key={adapter.id} to={"/admin/agent-console?connect=" + adapter.id}
              data-testid={"connector-" + adapter.id}
              className="block rounded-2xl border border-teal-200 bg-white p-5 text-slate-950">
              <h2 className="font-bold">{adapter.nameAr}</h2>
              <p className="mt-2 text-sm text-slate-600">{snap ? "ربط الهوية واسم العرض بإلياس" : "عرض الخريطة دون مشاركة موقعك"}</p>
              <span className="mt-3 inline-block font-semibold text-teal-800">{snap ? "إدارة ربط سناب شات" : "خرائط مَدار"}</span>
            </Link>;
          }
          const persistedStatus =
            (connection?.status as ConnectionStatus | undefined) ??
            "NOT_CONFIGURED";
          // GPS and insurance may never inherit an old ACTIVE label while the
          // server gate still rejects operational data or live-service claims.
          const status: ConnectionStatus =
            readiness && !readiness.canClaimLiveService
              ? "NOT_CONFIGURED"
              : persistedStatus;
          const view = statusStyle[status] ?? statusStyle.NOT_CONFIGURED;
          const Icon = view.icon;
          const actionLabel =
            adapter.connectionMode === "OAUTH"
              ? `تفويض ${adapter.nameAr}`
              : adapter.connectionMode === "PROVIDER_PORTAL"
                ? `فتح ${adapter.nameAr}`
                : `ربط ${adapter.nameAr}`;
          return (
            <article
              key={adapter.id}
              data-testid={"connector-" + adapter.id}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-950">{adapter.nameAr}</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {adapter.descriptionAr}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${view.className}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {catalogOnly ? "دليل الإعداد" : view.label}
                </span>
              </div>
              <p className="mt-4 min-h-10 text-xs leading-5 text-slate-500">
                {adapter.prerequisiteAr}
              </p>
              {readiness && (
                <div
                  className={`mt-3 rounded-xl border p-3 text-xs leading-5 ${readiness.canAcceptOperationalData ? "border-emerald-100 bg-emerald-50 text-emerald-800" : "border-amber-100 bg-amber-50 text-amber-900"}`}
                >
                  <p className="font-bold">
                    {readiness.canAcceptOperationalData
                      ? "جاهز لاستقبال بيانات تشغيلية"
                      : readiness.admissionState === "PREPARED"
                        ? "الإعداد موجود، لكن البيانات التشغيلية ما زالت محجوبة"
                        : "البيانات التشغيلية محجوبة"}
                  </p>
                  {!readiness.canAcceptOperationalData && (
                    <p className="mt-1">
                      الخطوة التالية: {readiness.nextRequirementAr}
                    </p>
                  )}
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <span className="text-[11px] font-medium text-slate-400">
                  {adapter.connectionMode === "OAUTH"
                    ? "تفويض مؤسسي"
                    : adapter.connectionMode === "PROVIDER_PORTAL"
                      ? "بوابة المزود"
                      : "إعداد خادمي محمي"}
                </span>
                {serviceUrl && (
                  <a
                    href={serviceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0052FF] px-4 py-2.5 text-sm font-bold text-white"
                  >
                    <ExternalLink className="h-4 w-4" />
                    فتح موقع {adapter.nameAr} (ليس تفويضًا)
                  </a>
                )}
                <button
                  type="button"
                  disabled={beginConnection.isPending}
                  onClick={() => {
                    selectConnector(adapter);
                    if (
                      !catalogOnly &&
                      adapter.connectionMode === "OAUTH"
                    )
                      void begin(adapter.id).catch(() =>
                        setNotice("تعذر بدء التفويض؛ راجع الإعداد."),
                      );
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0052FF] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {beginConnection.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ExternalLink className="h-4 w-4" />
                  )}
                  {beginConnection.isPending
                    ? "جارٍ البدء…"
                    : serviceUrl
                      ? "إعداد الربط مع HRB"
                      : catalogOnly
                        ? "عرض دليل الإعداد"
                        : actionLabel}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {(catalogOnly || selectedService || connectorId || supporting) && visibleCatalog.length === 0 && (
        <div
          role="status"
          className="rounded-xl border p-5 text-center text-slate-600"
        >
          لا توجد خدمات تطابق البحث.
          <button
            type="button"
            onClick={() => setSearch("")}
            className="mr-3 font-bold text-blue-700"
          >
            عرض جميع الخدمات
          </button>
        </div>
      )}
      </>}
    </div>
  );
}
