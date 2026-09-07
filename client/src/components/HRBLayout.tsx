import { useEffect, useState } from "react";
import { Home, LogOut, Menu, X, Zap } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { trpc } from "@/lib/trpc";

/**
 * قالب تنقل مقصود أن يكون صغيراً جداً.
 *
 * كل الوصول الوظيفي يبدأ من /dashboard حيث تُفلتر الأهداف حسب الحزمة والصلاحية
 * من الخادم. لذلك لا نكرر هنا روابط القطاعات أو الخدمات؛ تكرارها كان يسمح بظهور
 * زر في الشريط ثم رفضه لاحقاً من RouteGuard، أو بقائه بعد تغيير المسار.
 */
export default function HRBLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const logout = trpc.auth.logout.useMutation({
    onSuccess: () => {
      window.location.href = "/";
    },
  });

  const HomeLink = ({ onNavigate }: { onNavigate?: () => void }) => {
    const active = pathname === "/dashboard" || pathname === "/";
    return (
      <Link
        to="/dashboard"
        onClick={onNavigate}
        className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition ${
          active
            ? "bg-primary/15 text-primary"
            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
        }`}
      >
        <Home size={18} />
        {!desktopCollapsed ? <span>الرئيسية</span> : null}
      </Link>
    );
  };

  const LogoutButton = ({ compact = false }: { compact?: boolean }) => (
    <button
      type="button"
      onClick={() => logout.mutate()}
      disabled={logout.isPending}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-60"
      title={compact ? "تسجيل الخروج" : undefined}
    >
      <LogOut size={18} className="shrink-0" />
      {!compact ? <span>{logout.isPending ? "جارٍ تسجيل الخروج" : "تسجيل الخروج"}</span> : null}
    </button>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-background" dir="rtl">
      <aside
        className={`hidden shrink-0 flex-col border-l border-border bg-card transition-all duration-300 md:flex ${
          desktopCollapsed ? "w-16" : "w-64"
        }`}
      >
        <div className={`flex items-center border-b border-border py-5 ${desktopCollapsed ? "justify-center" : "gap-3 px-4"}`}>
          <div className="hrb-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
            <Zap className="h-5 w-5 text-white" />
          </div>
          {!desktopCollapsed ? (
            <div>
              <p className="text-sm font-black text-foreground">HRB</p>
              <p className="text-xs text-muted-foreground">إدارة الأعمال</p>
            </div>
          ) : null}
        </div>

        <nav className="flex-1 p-2" aria-label="التنقل الرئيسي">
          <HomeLink />
        </nav>

        <div className="border-t border-border p-2">
          <LogoutButton compact={desktopCollapsed} />
        </div>
      </aside>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-72 flex-col border-l border-border bg-card transition-transform duration-300 md:hidden ${
          drawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
        aria-hidden={!drawerOpen}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="hrb-gradient flex h-9 w-9 items-center justify-center rounded-xl">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-black">HRB</p>
              <p className="text-xs text-muted-foreground">إدارة الأعمال</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
            aria-label="إغلاق القائمة"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="flex-1 p-2" aria-label="التنقل الرئيسي للجوال">
          <HomeLink onNavigate={() => setDrawerOpen(false)} />
        </nav>
        <div className="border-t border-border p-2">
          <LogoutButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card/50 px-4 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-secondary md:hidden"
            aria-label="فتح القائمة"
          >
            <Menu size={18} />
          </button>
          <button
            type="button"
            onClick={() => setDesktopCollapsed(value => !value)}
            className="hidden rounded-lg p-2 text-muted-foreground transition hover:bg-secondary md:flex"
            aria-label={desktopCollapsed ? "توسيع القائمة" : "طي القائمة"}
          >
            <Menu size={18} />
          </button>
          <Link to="/dashboard" className="text-sm font-black text-foreground">
            HRB
          </Link>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          {children}
        </main>

        <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-card md:hidden" aria-label="التنقل السريع">
          <Link to="/dashboard" className="flex min-h-14 items-center justify-center gap-2 text-sm font-bold text-primary">
            <Home size={20} />
            <span>الرئيسية</span>
          </Link>
        </nav>
      </div>
    </div>
  );
}
