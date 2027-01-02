import { customerEssentials, madarBusiness, MadarEntry, ownerEssentials, OwnerNavigation } from "./MadarEntry";
import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Building2,
  ChevronDown,
  Home,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import type { ModuleCode } from "@shared/enterprise-modules";
import { trpc } from "@/lib/trpc";
import { customerChatHome } from "@/lib/eliasEntry";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  buildEnterpriseNavigation,
  findNavigationTitle,
  type NavigationGroup,
} from "../navigation/enterpriseNavigation";
import WorkspaceSwitcher from "./WorkspaceSwitcher";
import InterfaceReader from "./InterfaceReader";
import VoiceCommand from "./VoiceCommand";
import LanguageSwitcher from "./LanguageSwitcher";

function pathMatches(itemPath: string, pathname: string): boolean {
  if (itemPath === "/") return pathname === "/";
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

interface NavigationTreeProps {
  groups: readonly NavigationGroup[];
  expandedGroups: readonly string[];
  pathname: string;
  onToggle: (id: string) => void;
  onNavigate?: () => void;
  mobile?: boolean;
}

function NavigationTree({
  groups,
  expandedGroups,
  pathname,
  onToggle,
  onNavigate,
  mobile = false,
}: NavigationTreeProps) {
  return (
    <>
      {groups.map(group => {
        const active = group.items.some(item => pathMatches(item.path, pathname));
        const expanded = expandedGroups.includes(group.id);
        const GroupIcon = group.icon;

        return (
          <div key={group.id}>
            <button
              type="button"
              onClick={() => onToggle(group.id)}
              className={`w-full flex items-center gap-2 px-3 ${mobile ? "py-3" : "py-2.5"} rounded-xl text-sm transition-colors`}
              style={{
                background: !mobile && active ? "rgba(0,82,255,0.15)" : "transparent",
                color: active
                  ? mobile ? "var(--color-primary)" : "#60A5FA"
                  : mobile ? "var(--color-text-secondary)" : "rgba(255,255,255,0.58)",
                fontWeight: active ? 600 : 400,
              }}
              aria-expanded={expanded}
            >
              <GroupIcon className="w-4 h-4 flex-shrink-0" />
              <span className="flex-1 text-right">{group.label}</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>

            {expanded && (
              <div className={`${mobile ? "mr-8" : "mr-7 mt-0.5"} space-y-0.5`}>
                {group.items.map(item => (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === "/"}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `block px-3 ${mobile ? "py-2.5" : "py-2"} rounded-lg text-xs transition-colors ${isActive ? "font-semibold" : ""}`
                    }
                    style={({ isActive }) => ({
                      background: isActive ? mobile ? "rgba(30,64,175,0.06)" : "rgba(0,82,255,0.2)" : "transparent",
                      color: isActive
                        ? mobile ? "var(--color-primary)" : "#93C5FD"
                        : mobile ? "var(--color-text-secondary)" : "rgba(255,255,255,0.48)",
                    })}
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function ScopeVerificationState({
  failed,
  onRetry,
}: {
  failed: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#0A1628] p-6" dir="rtl">
      <div className="mx-auto flex min-h-[70vh] max-w-md items-center justify-center">
        <div className="w-full rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-white shadow-xl">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-blue-600/20">
            <Building2 className="h-6 w-6 text-blue-200" />
          </div>
          <h1 className="mt-4 text-lg font-black">
            {failed ? "تعذر التحقق من نطاق الجلسة" : "جارٍ التحقق من نطاق الجلسة"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-white/60">
            {failed
              ? "لم تُفتح قائمة المالك أو المؤسسة احترازيًا. أعد المحاولة بعد استقرار الاتصال."
              : "لن تظهر مساحة المالك أو مساحة المؤسسة حتى يثبت الخادم نوع الجلسة وصلاحياتها."}
          </p>
          {failed ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              إعادة المحاولة
            </button>
          ) : (
            <div className="mx-auto mt-5 h-7 w-7 animate-spin rounded-full border-2 border-blue-300 border-t-transparent" />
          )}
        </div>
      </div>
    </div>
  );
}

function OperationalWorkspaceShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [mobileExpandedGroup, setMobileExpandedGroup] = useState<string | null>("command");
  const location = useLocation();
  const { user, logout } = useAuth();
  const accountLabel = user?.email?.trim() || "حسابي";
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    staleTime: 60_000,
    retry: 1,
  });

  // Navigation is built only from server-authoritative session scope. There is
  // intentionally no sessionStorage, role mirror or default-module fallback:
  // a slow Safari/mobile response must never flash a tenant shell to the owner
  // or an owner shell to a tenant while identity is still unresolved.
  const serverAccess = modulesQuery.data?.access;
  const enabledModules: readonly ModuleCode[] = modulesQuery.data?.enabledModules ?? [];
  const permissions = serverAccess?.permissions ?? [];
  const role = serverAccess?.role ?? null;
  const isPlatformOwner = serverAccess?.isPlatformOwner === true
    && serverAccess?.shell === "PLATFORM_OWNER";
  const chatHome = customerChatHome(import.meta.env.VITE_HRB_APP_SCOPE, modulesQuery.data);

  const navGroups = useMemo(
    () => buildEnterpriseNavigation({ enabledModules, permissions, role, isPlatformOwner, chatHome, activityTemplate: modulesQuery.data?.activityTemplate }),
    [enabledModules, permissions, role, isPlatformOwner, chatHome, modulesQuery.data?.activityTemplate],
  );

  useEffect(() => {
    const activeGroup = navGroups.find(group =>
      group.items.some(item => pathMatches(item.path, location.pathname)),
    );
    if (!activeGroup) return;

    setExpandedGroups([activeGroup.id]);
  }, [location.pathname, navGroups]);

  const toggleGroup = (id: string) => {
    setExpandedGroups(current =>
      current.includes(id) ? current.filter(groupId => groupId !== id) : [...current, id],
    );
  };

  const toggleMobileGroup = (id: string) => {
    setMobileExpandedGroup(current => current === id ? null : id);
  };

  const canOpenEssentials = madarBusiness && navGroups.some(group => group.items.some(
    item => item.id === (isPlatformOwner ? "platform-owner" : "tasks"),
  ));
  const isEssentials = canOpenEssentials
    && location.pathname === (isPlatformOwner ? "/admin/platform" : "/tasks")
    && new URLSearchParams(location.search).get("view") === "essentials";
  const onHome = isPlatformOwner ? location.pathname === "/admin/platform"
    : ["/", "/dashboard", "/advisor", "/subscriber"].includes(location.pathname);
  const currentTitle = isEssentials ? "مَدار الأعمال" : findNavigationTitle(navGroups, location.pathname);
  const homePath = isPlatformOwner ? "/admin/platform" : "/";

  useEffect(() => {
    if (!madarBusiness || location.hash) return;
    document.getElementById("madar-view")?.scrollTo(0, 0);
  }, [location.pathname, isEssentials, location.hash]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
      window.location.assign("/login");
    } catch {
      setIsLoggingOut(false);
    }
  };

  const bottomTabs = useMemo(() => {
    const preferredIds = isPlatformOwner
      ? ["platform-owner", "owner-elias", "platform-tenants", "root-command", "platform-monitor"]
      : chatHome
        ? ["tenant-advisor", "dashboard", "inventory", "shipments", "alerts"]
        : ["dashboard", "shipments", "inventory", "alerts", "settings"];
    const tabs: Array<{ id: string; path: string; label: string; icon: NavigationGroup["icon"] }> = [];

    preferredIds.forEach(id => {
      const group = navGroups.find(candidate => candidate.items.some(item => item.id === id));
      const item = group?.items.find(candidate => candidate.id === id);
      if (group && item) tabs.push({ id: item.id, path: item.path, label: item.label, icon: item.tabIcon ?? group.icon });
    });

    if (tabs.length < 3) {
      navGroups.forEach(group => {
        group.items.forEach(item => {
          if (tabs.length >= 5 || tabs.some(tab => tab.path === item.path)) return;
          tabs.push({ id: item.id, path: item.path, label: item.label, icon: item.tabIcon ?? group.icon });
        });
      });
    }

    return tabs.slice(0, 5);
  }, [navGroups, isPlatformOwner, chatHome]);

  if (modulesQuery.isLoading) {
    return <ScopeVerificationState failed={false} onRetry={() => void modulesQuery.refetch()} />;
  }

  if (modulesQuery.isError || !modulesQuery.data) {
    return <ScopeVerificationState failed onRetry={() => void modulesQuery.refetch()} />;
  }

  // A global owner session is never a customer workspace. Refreshing the bare
  // domain or /dashboard always returns the owner to the platform control plane
  // before any tenant dashboard outlet can mount or issue tenant-scoped queries.
  if (isPlatformOwner && canOpenEssentials && location.pathname + location.search === customerEssentials) {
    return <Navigate to={ownerEssentials} replace />;
  }
  if (isPlatformOwner && ["/", "/dashboard", "/admin"].includes(location.pathname)) {
    return <Navigate to="/admin/platform" replace />;
  }

  // Only the bare home opens chat. Preserve activation, deep links, explicit
  // dashboard visits and any callback carrying query or fragment state.
  if (chatHome && location.pathname === "/" && !location.search && !location.hash) {
    return <Navigate to="/advisor" replace />;
  }

  return (
    <div className="app-shell" dir="rtl">
      <header className="app-header">
        <button
          type="button"
          onClick={() => {
            const active = navGroups.find(group => group.items.some(item => pathMatches(item.path, location.pathname)));
            setMobileExpandedGroup(active?.id ?? "governance");
            setDrawerOpen(true);
          }}
          className="grid size-11 shrink-0 -mr-2 place-items-center rounded-xl lg:hidden active:bg-white/10"
          aria-label="فتح القائمة"
        >
          <Menu className="w-5 h-5 text-white" />
        </button>
        <h1 id="workspace-title" className="min-w-0 truncate pl-2 text-sm font-bold text-white" title={currentTitle}>{currentTitle}</h1>
        <div className="mr-auto flex shrink-0 items-center gap-1 madar-tools">
          {canOpenEssentials && !isEssentials && !onHome && <MadarEntry owner={isPlatformOwner} compact />}
          <NavLink
            to={homePath}
            className="hidden size-11 place-items-center rounded-xl active:bg-white/10 sm:grid"
            aria-label="الرئيسية"
            title="الرئيسية"
          >
            <Home className="w-5 h-5 text-white/70" />
          </NavLink>
          <InterfaceReader
            compact
            className="min-h-11 min-w-11 border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:ring-white focus-visible:ring-offset-slate-950"
          />
          <VoiceCommand />
          <div className="[&>div>button]:min-h-11 [&>div>button]:min-w-11 [&>div>button]:justify-center [&>div>button>span]:hidden sm:[&>div>button>span]:inline">
            <LanguageSwitcher />
          </div>
          {!isPlatformOwner && (!madarBusiness || navGroups.some(group => group.items.some(item => item.id === "alerts"))) && (
            <NavLink to="/alerts" className="relative grid size-11 place-items-center rounded-xl active:bg-white/10" aria-label="التنبيهات">
              <Bell className="w-5 h-5 text-white/70" />
            </NavLink>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
            className="hidden size-11 place-items-center rounded-xl active:bg-white/10 disabled:opacity-50 sm:grid"
            aria-label="تسجيل الخروج"
            title="تسجيل الخروج"
          >
            <LogOut className="w-5 h-5 text-white/70" />
          </button>
          <div
            className="hidden w-8 h-8 rounded-full sm:flex items-center justify-center text-white text-[10px] font-bold bg-[#0052FF]"
            title={accountLabel}
            aria-label={accountLabel}
          >
            {isPlatformOwner ? "HRB" : (modulesQuery.data.tenant.code || "HRB").slice(0, 3).toUpperCase()}
          </div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="hidden lg:flex flex-col w-72 overflow-y-auto border-l border-white/10" style={{ background: "#0A1628" }}>
          <div className="p-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#0052FF]">
                <Building2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">مَدار الأعمال</p>
                <p className="text-[10px] text-white/50">
                  {isPlatformOwner ? "نطاق التحكم العالمي للمنصة" : "منصة إدارة الأعمال متعددة القطاعات"}
                </p>
              </div>
            </div>
          </div>

          <div className="p-2 border-b border-white/10">
            {isPlatformOwner ? (
              <div className="rounded-xl border border-blue-400/20 bg-blue-400/10 px-3 py-2 text-xs text-blue-100">
                <span dir="ltr" className="block break-all">{accountLabel}</span>
              </div>
            ) : (
              <WorkspaceSwitcher
                tenantName={modulesQuery.data.tenant.name}
                tenantCode={modulesQuery.data.tenant.code}
                isLoading={false}
              />
            )}
          </div>

          <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto" aria-label="القائمة الرئيسية">
            <NavigationTree
              groups={navGroups}
              expandedGroups={expandedGroups}
              pathname={location.pathname}
              onToggle={toggleGroup}
            />
          </nav>

          <div className="p-3 border-t border-white/10">
            <div className="mb-2 text-[11px] text-white/45">
              {isPlatformOwner
                ? "نطاق مالك HRB — لا يوجد مستأجر ضمن الجلسة"
                : `${enabledModules.length} خدمة مفعلة للمؤسسة الحالية`}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NavLink
                to={homePath}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/5"
              >
                <Home className="h-4 w-4" />
                الرئيسية
              </NavLink>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="flex items-center justify-center gap-2 rounded-xl border border-red-400/20 px-3 py-2 text-xs text-red-200 hover:bg-red-400/10 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {isLoggingOut ? "جارٍ الخروج…" : "خروج"}
              </button>
            </div>
          </div>
        </aside>

        <main id="madar-view" className="app-content flex-1 hide-scrollbar" aria-labelledby="workspace-title">
          {canOpenEssentials && onHome && !isEssentials && <MadarEntry owner={isPlatformOwner} />}
          <OwnerNavigation.Provider value={isPlatformOwner ? navGroups : []}>
            <Outlet />
          </OwnerNavigation.Provider>
        </main>
      </div>

      {bottomTabs.length > 0 && (
        <nav className="app-bottom-nav lg:hidden" aria-label="التنقل السريع">
          {bottomTabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <NavLink
                key={tab.id}
                to={tab.path}
                end={tab.path === "/"}
                className={({ isActive }) => `bottom-tab ${isActive ? "active" : ""}`}
              >
                <TabIcon className="w-5 h-5" />
                <span className="bottom-tab-label">{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      {drawerOpen && (
        <>
          <div className="drawer-overlay lg:hidden" onClick={() => setDrawerOpen(false)} />
          <div className="drawer-panel lg:hidden">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "var(--color-primary)" }}>
                  <Building2 className="w-4 h-4 text-white" />
                </div>
                <div>
                  <p className="text-sm font-bold" style={{ color: "var(--color-text)" }}>مَدار الأعمال</p>
                  <p className="text-[10px]" style={{ color: "var(--color-text-secondary)" }}>
                    {isPlatformOwner
                      ? accountLabel
                      : modulesQuery.data.tenant.name || "مساحة عمل المؤسسة"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl active:bg-gray-100"
                aria-label="إغلاق القائمة"
              >
                <X className="w-5 h-5" style={{ color: "var(--color-text-secondary)" }} />
              </button>
            </div>

            {canOpenEssentials && <div onClick={() => setDrawerOpen(false)}><MadarEntry owner={isPlatformOwner} /></div>}
            <nav className="max-h-[calc(100dvh-7rem)] space-y-0.5 overflow-y-auto pb-4" aria-label="قائمة الجوال">
              <NavigationTree
                groups={navGroups}
                expandedGroups={mobileExpandedGroup ? [mobileExpandedGroup] : []}
                pathname={location.pathname}
                onToggle={toggleMobileGroup}
                onNavigate={() => setDrawerOpen(false)}
                mobile
              />
            </nav>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
              <NavLink
                to={homePath}
                onClick={() => setDrawerOpen(false)}
                className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm"
              >
                <Home className="h-4 w-4" />
                الرئيسية
              </NavLink>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="flex items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-sm text-red-600 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {isLoggingOut ? "جارٍ الخروج…" : "خروج"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** External beneficiaries deliberately bypass the tenant operating shell. */
export default function Layout() {
  const location = useLocation();
  if (location.pathname === "/m/client" || location.pathname === "/client") {
    return <Outlet />;
  }
  return <OperationalWorkspaceShell />;
}
