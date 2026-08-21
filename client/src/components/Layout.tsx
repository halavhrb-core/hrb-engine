import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Building2,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";
import { CORE_MODULES, type ModuleCode } from "@shared/enterprise-modules";
import { trpc } from "@/lib/trpc";
import {
  buildEnterpriseNavigation,
  findNavigationTitle,
  type NavigationGroup,
} from "../navigation/enterpriseNavigation";
import WorkspaceSwitcher from "./WorkspaceSwitcher";
import VoiceCommand from "./VoiceCommand";
import LanguageSwitcher from "./LanguageSwitcher";

function readMirroredPermissions(): string[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem("hrb_permissions") || "[]");
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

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

function OperationalWorkspaceShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(["command", "business"]);
  const [mobileExpandedGroup, setMobileExpandedGroup] = useState<string | null>("command");
  const location = useLocation();
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    staleTime: 60_000,
    retry: 1,
  });

  const mirroredRole = (() => {
    try {
      return sessionStorage.getItem("hrb_role");
    } catch {
      return null;
    }
  })();

  const settled = !modulesQuery.isLoading;
  const serverAccess = modulesQuery.data?.access;

  const enabledModules: readonly ModuleCode[] = modulesQuery.data?.enabledModules
    ?? (settled ? [] : CORE_MODULES);
  const permissions = serverAccess?.permissions
    ?? (settled ? [] : readMirroredPermissions());
  const role = serverAccess?.role ?? (settled ? null : mirroredRole);
  const isPlatformOwner = serverAccess?.isPlatformOwner === true;

  const navGroups = useMemo(
    () => buildEnterpriseNavigation({ enabledModules, permissions, role, isPlatformOwner }),
    [enabledModules, permissions, role, isPlatformOwner],
  );

  useEffect(() => {
    const activeGroup = navGroups.find(group =>
      group.items.some(item => pathMatches(item.path, location.pathname)),
    );
    if (!activeGroup) return;

    setExpandedGroups(current =>
      current.includes(activeGroup.id) ? current : [...current, activeGroup.id],
    );
  }, [location.pathname, navGroups]);

  const toggleGroup = (id: string) => {
    setExpandedGroups(current =>
      current.includes(id) ? current.filter(groupId => groupId !== id) : [...current, id],
    );
  };

  const toggleMobileGroup = (id: string) => {
    setMobileExpandedGroup(current => current === id ? null : id);
  };

  const currentTitle = findNavigationTitle(navGroups, location.pathname);

  const bottomTabs = useMemo(() => {
    const preferredIds = ["dashboard", "shipments", "inventory", "alerts", "settings"];
    const tabs: Array<{ id: string; path: string; label: string; icon: NavigationGroup["icon"] }> = [];

    preferredIds.forEach(id => {
      const group = navGroups.find(candidate => candidate.items.some(item => item.id === id));
      const item = group?.items.find(candidate => candidate.id === id);
      if (group && item) tabs.push({ id: item.id, path: item.path, label: item.label, icon: group.icon });
    });

    if (tabs.length < 3) {
      navGroups.forEach(group => {
        group.items.forEach(item => {
          if (tabs.length >= 5 || tabs.some(tab => tab.path === item.path)) return;
          tabs.push({ id: item.id, path: item.path, label: item.label, icon: group.icon });
        });
      });
    }

    return tabs.slice(0, 5);
  }, [navGroups]);

  // A global owner session is never a customer workspace. Refreshing the bare
  // domain or /dashboard always returns the owner to the HRB control plane before
  // any tenant dashboard outlet can mount or issue tenant-scoped queries.
  if (isPlatformOwner && (location.pathname === "/" || location.pathname === "/dashboard")) {
    return <Navigate to="/admin/platform" replace />;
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
          className="p-2 -mr-2 rounded-xl lg:hidden active:bg-white/10"
          aria-label="فتح القائمة"
        >
          <Menu className="w-5 h-5 text-white" />
        </button>
        <h1 className="text-sm font-bold mr-3 lg:mr-0 text-white">{currentTitle}</h1>
        <div className="mr-auto flex items-center gap-1">
          <VoiceCommand />
          <LanguageSwitcher />
          {!isPlatformOwner && (
            <NavLink to="/alerts" className="relative p-2 rounded-xl active:bg-white/10" aria-label="التنبيهات">
              <Bell className="w-5 h-5 text-white/70" />
            </NavLink>
          )}
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[10px] font-bold bg-[#0052FF]"
            title={isPlatformOwner ? "مالك منصة HRB" : modulesQuery.data?.tenant.name || "HRB Engine"}
            aria-label={isPlatformOwner ? "مالك منصة HRB" : modulesQuery.data?.tenant.name || "HRB Engine"}
          >
            {isPlatformOwner ? "HRB" : (modulesQuery.data?.tenant.code || "HRB").slice(0, 3).toUpperCase()}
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
                <p className="text-sm font-bold text-white">HRB ENGINE</p>
                <p className="text-[10px] text-white/50">
                  {isPlatformOwner ? "نطاق التحكم العالمي للمنصة" : "منصة إدارة الأعمال متعددة القطاعات"}
                </p>
              </div>
            </div>
          </div>

          <div className="p-2 border-b border-white/10">
            {isPlatformOwner ? (
              <div className="rounded-xl border border-blue-400/20 bg-blue-400/10 px-3 py-2 text-xs text-blue-100">
                نطاق مالك HRB — لا توجد مؤسسة عميل محددة
              </div>
            ) : (
              <WorkspaceSwitcher
                tenantName={modulesQuery.data?.tenant.name}
                tenantCode={modulesQuery.data?.tenant.code}
                isLoading={modulesQuery.isLoading}
              />
            )}
          </div>

          {modulesQuery.isError && (
            <button
              type="button"
              onClick={() => modulesQuery.refetch()}
              className="m-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-right text-xs text-amber-200"
            >
              تعذر تحميل نطاق الوصول. اضغط لإعادة المحاولة.
            </button>
          )}

          <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto" aria-label="القائمة الرئيسية">
            <NavigationTree
              groups={navGroups}
              expandedGroups={expandedGroups}
              pathname={location.pathname}
              onToggle={toggleGroup}
            />
          </nav>

          <div className="p-3 border-t border-white/10 text-[11px] text-white/45">
            {modulesQuery.isLoading
              ? "جاري التحقق من الحزم والصلاحيات..."
              : isPlatformOwner
                ? "نطاق مالك HRB — لا يوجد مستأجر ضمن الجلسة"
                : `${enabledModules.length} وحدة مفعلة للمؤسسة الحالية`}
          </div>
        </aside>

        <main className="app-content flex-1 hide-scrollbar">
          <Outlet />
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
                  <p className="text-sm font-bold" style={{ color: "var(--color-text)" }}>HRB ENGINE</p>
                  <p className="text-[10px]" style={{ color: "var(--color-text-secondary)" }}>
                    {isPlatformOwner
                      ? "تحكم مالك منصة HRB"
                      : modulesQuery.data?.tenant.name || "مساحة عمل المؤسسة"}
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
