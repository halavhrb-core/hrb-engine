import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard, Package, Truck, Users, UserCheck,
  FileText, Wrench, MapPin, BarChart3, Menu, X, Home,
  Zap, Bell, LogOut, ChevronRight, ChevronDown, ChevronUp,
  Settings, UserCircle
} from "lucide-react";
import { trpc } from "@/lib/trpc";

const navGroups = [
  {
    label: "الرئيسية",
    items: [{ path: "/dashboard", label: "لوحة التحكم", icon: LayoutDashboard }]
  },
  // Every link below pointed at a /sectors/* address that no route answered.
  //
  // Three different buttons — الأسطول, الشحنات, الرحلات — all pointed at the same
  // dead path, /sectors/logistics, while the pages sat at logistics/fleet,
  // logistics/shipments and logistics/trips. This was not a typo but a naming
  // convention the router never implemented: the sidebar was written against one
  // scheme and the routes against another, so the pages existed, the buttons
  // existed, and nothing connected them.
  //
  // قطع الغيار mattered most. inventory/spare-parts is registered and its page is
  // built, and the only button leading there addressed /sectors/inventory — so the
  // spare-parts sector was finished and unreachable.
  {
    label: "اللوجستيات",
    items: [
      { path: "/logistics/fleet", label: "الأسطول", icon: Truck },
      { path: "/logistics/shipments", label: "الشحنات", icon: Package },
      { path: "/logistics/trips", label: "الرحلات", icon: MapPin },
      { path: "/logistics/customers", label: "العملاء", icon: Users },
    ]
  },
  {
    label: "الموارد البشرية",
    items: [
      { path: "/hr/employees", label: "الموظفون", icon: UserCheck },
    ]
  },
  {
    label: "المالية",
    items: [
      { path: "/accounting/receivables", label: "الفواتير", icon: FileText },
      { path: "/inventory/spare-parts", label: "قطع الغيار", icon: Wrench },
    ]
  },
  {
    label: "عمليات الفروع",
    items: [
      { path: "/retail/operations", label: "المشتريات والإقفالات", icon: Package },
    ]
  },
  {
    label: "الإدارة",
    items: [
      { path: "/settings/ai-providers", label: "إعدادات AI", icon: Settings },
      { path: "/admin/readiness", label: "جاهزية الإطلاق", icon: BarChart3 },
    ]
  },
];

// The mobile bar carried the same dead addresses as the sidebar. It matters more
// here: this is the bar a driver taps from the cab.
const bottomNavItems = [
  { path: "/dashboard", label: "الرئيسية", icon: Home },
  { path: "/logistics/shipments", label: "الشحنات", icon: Package },
  { path: "/logistics/fleet", label: "الأسطول", icon: Truck },
  { path: "/logistics/customers", label: "العملاء", icon: Users },
  { path: "/accounting/receivables", label: "الفواتير", icon: FileText },
];

export default function HRBLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => { setDrawerOpen(false); }, [location]);

  const logout = trpc.auth.logout.useMutation({
    onSuccess: () => { window.location.href = "/"; }
  });

  const toggleGroup = (label: string) => setCollapsedGroups(prev => ({ ...prev, [label]: !prev[label] }));

  const NavContent = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 px-4 py-5 border-b border-border shrink-0">
        <div className="w-9 h-9 rounded-xl hrb-gradient flex items-center justify-center shrink-0">
          <Zap className="w-5 h-5 text-white" />
        </div>
        <div>
          <p className="font-bold text-sm text-foreground leading-tight">HRB Engine</p>
          <p className="text-xs text-muted-foreground">منصة إدارة الأعمال التكاملية</p>
        </div>
      </div>
      <nav className="flex-1 py-3 overflow-y-auto px-1">
        {navGroups.map(group => {
          const isCollapsed = collapsedGroups[group.label] ?? false;
          const isGroupActive = group.items.some(i => location === i.path || (i.path !== "/" && location.startsWith(i.path)));
          return (
            <div key={group.label} className="mb-1">
              <button onClick={() => toggleGroup(group.label)}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${isGroupActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}>
                <span>{group.label}</span>
                {isCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
              </button>
              {!isCollapsed && group.items.map(item => {
                const Icon = item.icon;
                const active = location === item.path || (item.path !== "/" && location.startsWith(item.path));
                return (
                  <Link key={item.path} href={item.path} onClick={onNavigate}>
                    <div className={`flex items-center gap-3 mx-2 px-3 py-2.5 rounded-lg mb-0.5 cursor-pointer transition-all duration-150
                      ${active ? "bg-primary/15 text-primary border border-primary/20" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
                      <Icon size={17} className="shrink-0" />
                      <span className="text-sm font-medium truncate">{item.label}</span>
                      {active && <ChevronRight size={13} className="mr-auto opacity-60" />}
                    </div>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-border p-3 shrink-0">
        <button onClick={() => logout.mutate()}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors">
          <LogOut size={17} className="shrink-0" />
          <span className="text-sm">تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-background overflow-hidden" dir="rtl">
      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex flex-col ${desktopCollapsed ? "w-16" : "w-64"} transition-all duration-300 bg-card border-l border-border shrink-0`}>
        {desktopCollapsed ? (
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-center py-5 border-b border-border">
              <div className="w-9 h-9 rounded-xl hrb-gradient flex items-center justify-center">
                <Zap className="w-5 h-5 text-white" />
              </div>
            </div>
            <nav className="flex-1 py-3 overflow-y-auto">
              {navGroups.flatMap(g => g.items).map(item => {
                const Icon = item.icon;
                const active = location === item.path || (item.path !== "/" && location.startsWith(item.path));
                return (
                  <Link key={item.path} href={item.path}>
                    <div className={`flex items-center justify-center mx-2 p-2.5 rounded-lg mb-0.5 cursor-pointer transition-all ${active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`} title={item.label}>
                      <Icon size={18} />
                    </div>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-border p-3">
              <button onClick={() => logout.mutate()} className="flex items-center justify-center w-full p-2.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors" title="تسجيل الخروج">
                <LogOut size={17} />
              </button>
            </div>
          </div>
        ) : <NavContent />}
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setDrawerOpen(false)} />}

      {/* Mobile Drawer */}
      <aside className={`fixed top-0 right-0 h-full w-72 z-50 bg-card border-l border-border transform transition-transform duration-300 md:hidden ${drawerOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="absolute top-3 left-3">
          <button onClick={() => setDrawerOpen(false)} className="p-2 rounded-lg hover:bg-secondary text-muted-foreground transition-colors">
            <X size={18} />
          </button>
        </div>
        <NavContent onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-14 border-b border-border bg-card/50 backdrop-blur-sm flex items-center px-4 gap-3 shrink-0">
          <button onClick={() => setDrawerOpen(true)} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground md:hidden">
            <Menu size={18} />
          </button>
          <button onClick={() => setDesktopCollapsed(!desktopCollapsed)} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hidden md:flex">
            <Menu size={18} />
          </button>
          <span className="text-sm font-semibold text-foreground md:hidden">HRB Engine</span>
          <div className="flex-1" />
          <button className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground relative">
            <Bell size={18} />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary rounded-full" />
          </button>
          <div className="w-8 h-8 rounded-full hrb-gradient flex items-center justify-center text-white text-xs font-bold cursor-pointer">F</div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-20 md:pb-6">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="fixed bottom-0 left-0 right-0 z-30 bg-card border-t border-border md:hidden">
          <div className="flex items-center justify-around px-2 py-1.5">
            {bottomNavItems.map(item => {
              const Icon = item.icon;
              const active = location === item.path || (item.path !== "/" && location.startsWith(item.path));
              return (
                <Link key={item.path} href={item.path}>
                  <div className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-all duration-150 min-w-[52px] ${active ? "text-primary" : "text-muted-foreground"}`}>
                    <Icon size={20} className={active ? "stroke-[2.5]" : "stroke-2"} />
                    <span className="text-[10px] font-medium leading-tight">{item.label}</span>
                    {active && <div className="w-1 h-1 rounded-full bg-primary mt-0.5" />}
                  </div>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
