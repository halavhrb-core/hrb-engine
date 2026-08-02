import { useLocation } from "wouter";
import { Home, Grid3X3 } from "lucide-react";

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface SectorLayoutProps {
  children: React.ReactNode;
  sectorName: string;
  sectorColor: string;
  navItems: NavItem[];
  sectorIcon: React.ComponentType<{ size?: number; className?: string }>;
}

export default function SectorLayout({
  children,
  sectorName,
  sectorColor,
  navItems,
  sectorIcon: SectorIcon,
}: SectorLayoutProps) {
  const [location, navigate] = useLocation();

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col w-full max-w-full overflow-x-hidden" dir="rtl">
      {/* Header — مطابق للصورة الثانية */}
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-50 shadow-sm">
        <button
          onClick={() => navigate("/")}
          className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors shrink-0"
        >
          <Home size={16} className="text-gray-600" />
        </button>
        <div className={`w-8 h-8 bg-gradient-to-br ${sectorColor} rounded-lg flex items-center justify-center shrink-0`}>
          <SectorIcon size={16} className="text-white" />
        </div>
        <h1 className="font-bold text-gray-900 text-base flex-1 truncate">{sectorName}</h1>
        <button
          onClick={() => navigate("/hub")}
          className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors shrink-0"
        >
          <Grid3X3 size={16} className="text-gray-600" />
        </button>
      </header>

      {/* Horizontal scroll nav — مطابق للصورة الثانية */}
      <nav className="bg-white border-b border-gray-200 overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
        <div className="flex gap-1 px-3 py-2 min-w-max">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.path || (item.path !== "/" && location.startsWith(item.path + "/"));
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                <Icon size={13} />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Content — عرض كامل بلا قص */}
      <main className="flex-1 w-full overflow-x-hidden">
        {children}
      </main>
    </div>
  );
}
