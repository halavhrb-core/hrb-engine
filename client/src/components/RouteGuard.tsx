import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import type { ModuleCode } from "@shared/enterprise-modules";
import { trpc } from "@/lib/trpc";

interface RouteGuardProps {
  children?: React.ReactNode;
  moduleCode?: ModuleCode;
}

type PermissionStatus = "loading" | "allowed" | "denied" | "error";

function StateCard({ title, message, action }: { title: string; message: string; action?: () => void }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">{message}</p>
        {action && (
          <button
            type="button"
            onClick={action}
            className="mt-5 rounded-xl bg-[#0052FF] px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Protects routes twice:
 * 1) tenant package activation, and 2) server-authoritative RBAC permission.
 * It can wrap a single page or act as a parent route through <Outlet />.
 */
export default function RouteGuard({ children, moduleCode }: RouteGuardProps) {
  const location = useLocation();
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    enabled: Boolean(moduleCode),
    staleTime: 60_000,
    retry: 1,
  });

  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem("hrb_token");

    if (!token || token === "session_active") {
      setPermissionStatus("denied");
      return () => controller.abort();
    }

    setPermissionStatus("loading");
    fetch("/api/auth/check-access", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ route: location.pathname }),
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json().catch(() => ({ allowed: false }));
        if (!response.ok && response.status >= 500) throw new Error("permission service unavailable");
        setPermissionStatus(data.allowed ? "allowed" : "denied");
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPermissionStatus("error");
      });

    return () => controller.abort();
  }, [attempt, location.pathname]);

  if (moduleCode && modulesQuery.isLoading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (moduleCode && modulesQuery.isError) {
    return (
      <StateCard
        title="تعذر التحقق من حزم المؤسسة"
        message="لم نتمكن من قراءة إعدادات المؤسسة بأمان. لم يتم فتح الوحدة احترازيًا."
        action={() => modulesQuery.refetch()}
      />
    );
  }

  if (moduleCode && !modulesQuery.data?.enabledModules.includes(moduleCode)) {
    return (
      <StateCard
        title="الوحدة غير مفعلة"
        message="هذه الحزمة غير مفعلة للمؤسسة الحالية. يمكن لمدير المنصة تفعيلها دون حذف أي بيانات."
      />
    );
  }

  if (permissionStatus === "loading") {
    return (
      <div className="flex h-40 items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (permissionStatus === "error") {
    return (
      <StateCard
        title="تعذر التحقق من الصلاحية"
        message="فشل الاتصال بخدمة الصلاحيات، ولذلك لم يُفتح المسار احترازيًا."
        action={() => setAttempt(value => value + 1)}
      />
    );
  }

  if (permissionStatus === "denied") {
    return (
      <StateCard
        title="غير مصرح بالدخول"
        message="لا يملك حسابك الصلاحية المطلوبة لهذا القسم. لم يتم عرض أي بيانات من الوحدة."
      />
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
