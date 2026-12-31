import React from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { ModuleCode } from "@shared/enterprise-modules";
import { trpc } from "@/lib/trpc";

interface RouteGuardProps {
  children?: React.ReactNode;
  moduleCode?: ModuleCode;
  accessRoute?: string;
  platformOwnerOnly?: boolean;
}

// Only offer an owner destination after the server denies the tenant route.
// Do not forward query parameters, switch tenants, or mount the denied screen.
function ownerAlternative(pathname: string) {
  switch (pathname.replace(/\/+$/, "")) {
    case "/integrations":
      return { title: "ربط حسابات المؤسسة", to: "/admin/integrations", label: "عرض دليل الربط للمالك" };
    case "/advisor":
      return { title: "مستشار المؤسسة", to: "/admin/agent-console", label: "فتح إلياس للمالك" };
    case "/modules":
      return { title: "تطبيقات المؤسسة", to: "/admin/modules", label: "إدارة حزم المؤسسات" };
    case "/activation":
      return { title: "تفعيل المؤسسة", to: "/admin/tenants", label: "مراجعة طلبات التفعيل" };
    case "/onboarding/data":
      return { title: "إدخال بيانات المؤسسة", to: "/admin/tenants", label: "مراجعة قبول المؤسسات" };
    case "/inventory/items":
      return { title: "مخزون المؤسسة", to: "/admin/tenants", label: "إدارة المؤسسات" };
    case "/retail/pos":
      return { title: "نقطة بيع المؤسسة", to: "/admin/tenants", label: "إدارة المؤسسات", cashier: true };
    case "/workspace":
      return { title: "مساحة عمل المؤسسة", to: "/admin/platform", label: "فتح مساحة مالك المنصة" };
  }
}

function StateCard({ title, message, action, actionLabel = "إعادة المحاولة", to }: {
  title: string;
  message: string;
  action?: () => void;
  actionLabel?: string;
  to?: string;
}) {
  const buttonClass = "mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#0052FF] px-4 py-2 text-sm font-semibold text-white";
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">{message}</p>
        {to ? (
          <Link to={to} replace className={buttonClass}>{actionLabel}</Link>
        ) : action && (
          <button type="button" onClick={action} className={buttonClass}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Protects routes twice:
 * 1) tenant package activation, and 2) server-authoritative RBAC permission.
 * Platform-owner routes are a separate global control plane and never imply
 * membership in the tenant shown by an operational route.
 *
 * Only the exact /sectors/ai route is the tenant business-service surface.
 * Historical nested /sectors/ai/* control paths remain under their original
 * owner/admin guard so an old deep link can never inherit tenant AI authority.
 */
export default function RouteGuard({ children, moduleCode, accessRoute, platformOwnerOnly = false }: RouteGuardProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const guardedRoute = accessRoute ?? location.pathname;
  const aiServiceRoute = guardedRoute === "/sectors/ai";
  const effectiveModuleCode: ModuleCode | undefined = aiServiceRoute ? "ai_services" : moduleCode;
  const effectivePlatformOwnerOnly = aiServiceRoute ? false : platformOwnerOnly;
  const needsModuleState = Boolean(effectiveModuleCode || effectivePlatformOwnerOnly);

  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    enabled: needsModuleState,
    staleTime: 60_000,
    retry: 1,
  });
  const accessQuery = trpc.modules.canAccessRoute.useQuery(
    { route: guardedRoute },
    { staleTime: 15_000, retry: 1 },
  );
  const utils = trpc.useUtils();
  const activateModule = trpc.modules.activateCurrentTenantModule.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.modules.current.invalidate(),
        utils.modules.canAccessRoute.invalidate({ route: guardedRoute }),
      ]);
    },
  });

  if ((needsModuleState && modulesQuery.isLoading) || accessQuery.isLoading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (needsModuleState && modulesQuery.isError) {
    return (
      <StateCard
        title="تعذر التحقق من نطاق الوصول"
        message="لم نتمكن من قراءة إعدادات الوصول بأمان. لم يتم فتح الوحدة احترازيًا."
        action={() => modulesQuery.refetch()}
      />
    );
  }

  if (accessQuery.isError) {
    return (
      <StateCard
        title="تعذر التحقق من الصلاحية"
        message="فشل الاتصال بخدمة الصلاحيات، ولذلك لم يُفتح المسار احترازيًا."
        action={() => accessQuery.refetch()}
      />
    );
  }

  // Only the authenticated server can replace the mistaken tenant AI link.
  // The tenant component never mounts during this scope correction.
  if (modulesQuery.data?.access.isPlatformOwner === true && accessQuery.data?.redirectTo) {
    return <Navigate to={accessQuery.data.redirectTo} replace />;
  }

  if (effectivePlatformOwnerOnly && modulesQuery.data?.access.isPlatformOwner !== true) {
    return (
      <StateCard
        title="هذه منطقة مالك منصة HRB"
        message="إدارة المؤسسة لا تمنح صلاحية تشغيل المنصة أو الوصول إلى مستأجرين آخرين."
      />
    );
  }

  if (effectiveModuleCode && !modulesQuery.data?.enabledModules.includes(effectiveModuleCode)) {
    const canActivate = modulesQuery.data?.access.shell === "TENANT_ADMIN";
    const ownerScope = modulesQuery.data?.access.isPlatformOwner === true;
    return (
      <StateCard
        title="الوحدة غير مفعلة"
        message={ownerScope
          ? "اختر المؤسسة صراحةً من بوابة مالك HRB لإدارة حزمها؛ لم يتم ربط جلسة المالك بأي عميل."
          : activateModule.isError
            ? "تعذر تفعيل الحزمة. لم تُحذف أي بيانات؛ أعد المحاولة أو راجع حالة المؤسسة."
            : "هذه الخدمة غير مفعلة للمؤسسة الحالية. يمكن لمدير المؤسسة تفعيلها؛ سيُسجل الإجراء ويُحدّث الوصول تلقائيًا."}
        action={canActivate && !activateModule.isPending ? () => activateModule.mutate({ moduleCode: effectiveModuleCode }) : undefined}
        actionLabel={activateModule.isPending ? "جارٍ التفعيل…" : "تفعيل الخدمة الآن"}
      />
    );
  }

  if (!accessQuery.data?.allowed) {
    const owner = modulesQuery.data?.access;
    if (accessQuery.data?.allowed === false && owner?.isPlatformOwner === true && owner.shell === "PLATFORM_OWNER") {
      const alternative = ownerAlternative(location.pathname);
      if (alternative) {
        return (
          <StateCard
            title={alternative.title}
            message={alternative.cashier
              ? "أنت في حساب مالك المنصة. لإتمام عملية بيع، استخدم جلسة مستقلة بحساب كاشير مخوّل للفرع والصندوق."
              : "أنت في حساب مالك المنصة. لاستخدام هذا القسم، افتح جلسة مستقلة بحساب عضو مخوّل في المؤسسة."}
            to={alternative.to}
            actionLabel={alternative.label}
          />
        );
      }
    }
    return (
      <StateCard
        title="غير مصرح بالدخول"
        message={modulesQuery.data?.access.isPlatformOwner
          ? "هذا القسم مخصص لعمل مؤسسة. يمكنك العودة لإدارة HRB واستخدام خدمات المنصة المتاحة لحسابك."
          : "لا يملك حسابك الصلاحية المطلوبة لهذا القسم. لم يتم عرض أي بيانات من الوحدة."}
        action={() => navigate(modulesQuery.data?.access.isPlatformOwner ? "/admin/platform" : "/")}
        actionLabel="العودة للرئيسية"
      />
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
