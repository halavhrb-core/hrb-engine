import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { ChevronLeft, Menu, X, Zap, LayoutDashboard, Grid3X3, Bell, LogOut } from "lucide-react";
import { trpc } from "@/lib/trpc";

interface NavItem {
  path: string;
  label: string;
  icon: React.ElementType;
}

interface SectorLayoutProps {
  children: React.ReactNode;
  sectorName: string;
  sectorColor: string;
  navItems: NavItem[];
  sectorIcon: React.ElementType;
}

export default function SectorLayout({
  children,
  sectorName,
  sectorColor,
  navItems,
  sectorIcon: SectorIcon,
}: SectorLayoutProps) {
  const [location] = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => { setDrawerOpen(false); }, [location]);

  const logout = trpc.auth.logout.useMutation({
    onSuccess: () => { window.location.href = "/"; }
  });

  const NavLinks = ({ onClick }: { onClick?: () => void }) => (
    <nav className="flex flex-col gap-1 p-3">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = location === item.path || location.startsWith(item.path + "/");
        return (
          <Link key={item.path} href={item.path}>
            <a
              onClick={onClick}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              }`}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </a>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background flex" dir="rtl">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 border-l border-border bg-card shrink-0 h-screen sticky top-0">
        {/* Brand */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-border">
          <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${sectorColor} flex items-center justify-center shrink-0`}>
            <SectorIcon className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-bold text-sm text-foreground">{sectorName}</p>
            <p className="text-xs text-muted-foreground">HRB Engine</p>
          </div>
        </div>
        {/* Back to Hub */}
        <div className="px-3 pt-3">
          <Link href="/hub">
            <a className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
              <Grid3X3 size={14} />
              <span>كل القطاعات</span>
            </a>
          </Link>
          <Link href="/dashboard">
            <a className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
              <LayoutDashboard size={14} />
              <span>مركز القيادة</span>
            </a>
          </Link>
        </div>
        {/* Nav */}
        <div className="flex-1 overflow-y-auto">
          <NavLinks />
        </div>
        {/* Footer */}
        <div className="border-t border-border p-3">
          <button
            onClick={() => logout.mutate()}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <LogOut size={14} />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="relative mr-auto w-72 bg-card h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${sectorColor} flex items-center justify-center`}>
                  <SectorIcon className="w-4 h-4 text-white" />
                </div>
                <p className="font-bold text-sm">{sectorName}</p>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-secondary">
                <X size={18} />
              </button>
            </div>
            <div className="px-3 pt-2">
              <Link href="/hub">
                <a onClick={() => setDrawerOpen(false)} className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                  <Grid3X3 size={14} /><span>كل القطاعات</span>
                </a>
              </Link>
            </div>
            <div className="flex-1 overflow-y-auto">
              <NavLinks onClick={() => setDrawerOpen(false)} />
            </div>
          </div>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border px-4 h-14 flex items-center justify-between">
          <button onClick={() => setDrawerOpen(true)} className="p-2 rounded-lg hover:bg-secondary">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <div className={`w-7 h-7 rounded-lg bg-gradient-to-br ${sectorColor} flex items-center justify-center`}>
              <SectorIcon className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-sm">{sectorName}</span>
          </div>
          <Link href="/hub">
            <a className="p-2 rounded-lg hover:bg-secondary text-muted-foreground">
              <Grid3X3 size={18} />
            </a>
          </Link>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
