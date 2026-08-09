import { useState } from 'react';
import { Truck, ShoppingCart, Wrench, HardHat, Briefcase, Sprout, ArrowLeft, BarChart3, Package, Users, DollarSign, MapPin, Shield, FileText, Settings, Layers, ClipboardList, Calculator, Archive, Calendar, Fuel, Thermometer, Droplets, Factory, Store, Warehouse as WarehouseIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const sectors = [
  {
    id: 'logistics',
    title: 'اللوجستيات والنقل',
    icon: Truck,
    gradient: 'from-blue-600 to-blue-800',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    modules: [
      { name: 'الشحنات', icon: Package, path: '/logistics/shipments' },
      { name: 'الرحلات', icon: MapPin, path: '/logistics/trips' },
      { name: 'التتبع المباشر', icon: MapPin, path: '/logistics/tracking' },
      { name: 'الأسطول', icon: Truck, path: '/logistics/fleet' },
      { name: 'السائقون', icon: Users, path: '/logistics/drivers' },
      { name: 'العملاء', icon: Users, path: '/logistics/customers' },
      { name: 'طلبات النقل', icon: ClipboardList, path: '/logistics/transport-requests' },
      { name: 'المصروفات', icon: DollarSign, path: '/logistics/expenses' },
      { name: 'الحوادث', icon: Shield, path: '/logistics/incidents' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'التقارير', icon: BarChart3, path: '/reports' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
  {
    id: 'supermarket',
    title: 'السوبرماركت والتجزئة',
    icon: ShoppingCart,
    gradient: 'from-green-600 to-green-800',
    bg: 'bg-green-50',
    border: 'border-green-200',
    modules: [
      { name: 'نقطة البيع (كاشير)', icon: ShoppingCart, path: '/retail/pos' },
      { name: 'المنتجات', icon: Package, path: '/retail/products' },
      { name: 'العملاء', icon: Users, path: '/retail/customers' },
      { name: 'المخزون', icon: Layers, path: '/inventory' },
      { name: 'حركات المخزون', icon: Archive, path: '/inventory/movements' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'الفواتير', icon: FileText, path: '/accounting/invoices' },
      { name: 'التقارير', icon: BarChart3, path: '/retail/reports' },
      { name: 'المستودعات', icon: WarehouseIcon, path: '/warehouse' },
      { name: 'أوامر الشراء', icon: ClipboardList, path: '/warehouse/purchase-orders' },
      { name: 'الموظفون', icon: Users, path: '/hr/employees' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
  {
    id: 'spareparts',
    title: 'قطع الغيار',
    icon: Wrench,
    gradient: 'from-orange-600 to-orange-800',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    modules: [
      { name: 'كتالوج القطع', icon: Package, path: '/warehouse/items' },
      { name: 'المستودعات', icon: WarehouseIcon, path: '/warehouse' },
      { name: 'حركات المخزون', icon: Archive, path: '/warehouse/movements' },
      { name: 'أوامر الشراء', icon: ClipboardList, path: '/warehouse/purchase-orders' },
      { name: 'الجرد', icon: Layers, path: '/inventory/count' },
      { name: 'قطع الغيار', icon: Wrench, path: '/inventory/spare-parts' },
      { name: 'الراكد', icon: Package, path: '/inventory/dead-stock' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'الفواتير', icon: FileText, path: '/accounting/invoices' },
      { name: 'العملاء', icon: Users, path: '/crm' },
      { name: 'التقارير', icon: BarChart3, path: '/reports' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
  {
    id: 'contractors',
    title: 'المقاولون',
    icon: HardHat,
    gradient: 'from-purple-600 to-purple-800',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    modules: [
      { name: 'المشاريع', icon: Factory, path: '/projects' },
      { name: 'العقود', icon: FileText, path: '/projects/contracts' },
      { name: 'جداول الكميات', icon: ClipboardList, path: '/projects/boq' },
      { name: 'المستخلصات', icon: DollarSign, path: '/projects/progress-claims' },
      { name: 'الجدول الزمني', icon: Calendar, path: '/projects/schedule' },
      { name: 'الموارد', icon: Users, path: '/projects/resources' },
      { name: 'السلامة والجودة', icon: Shield, path: '/projects/quality-safety' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'المخزون', icon: Layers, path: '/inventory' },
      { name: 'الموظفون', icon: Users, path: '/hr/employees' },
      { name: 'التقارير', icon: BarChart3, path: '/reports' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
  {
    id: 'offices',
    title: 'المكاتب الخدمية',
    icon: Briefcase,
    gradient: 'from-slate-600 to-slate-800',
    bg: 'bg-slate-50',
    border: 'border-slate-200',
    modules: [
      { name: 'العقود', icon: FileText, path: '/crm/contracts' },
      { name: 'عروض الأسعار', icon: ClipboardList, path: '/crm/quotations' },
      { name: 'الشكاوى', icon: Users, path: '/crm/complaints' },
      { name: 'الأرشيف', icon: Archive, path: '/documents/archive' },
      { name: 'الموافقات', icon: Shield, path: '/documents/approvals' },
      { name: 'البحث', icon: FileText, path: '/documents/search' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'الفواتير', icon: FileText, path: '/accounting/invoices' },
      { name: 'الموظفون', icon: Users, path: '/hr/employees' },
      { name: 'الحضور', icon: Calendar, path: '/hr/attendance' },
      { name: 'التقارير', icon: BarChart3, path: '/reports' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
  {
    id: 'farms',
    title: 'المزارع',
    icon: Sprout,
    gradient: 'from-emerald-600 to-emerald-800',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    modules: [
      { name: 'المزارع', icon: Sprout, path: '/locations/farms' },
      { name: 'المستودعات', icon: WarehouseIcon, path: '/locations/warehouses' },
      { name: 'المخزون', icon: Layers, path: '/inventory' },
      { name: 'حركات المخزون', icon: Archive, path: '/inventory/movements' },
      { name: 'المراقبة', icon: Thermometer, path: '/monitoring' },
      { name: 'الحساسات', icon: Droplets, path: '/monitoring/sensors' },
      { name: 'المحاسبة', icon: Calculator, path: '/accounting' },
      { name: 'المصروفات', icon: DollarSign, path: '/logistics/expenses' },
      { name: 'العمالة', icon: Users, path: '/hr/employees' },
      { name: 'الحضور', icon: Calendar, path: '/hr/attendance' },
      { name: 'التقارير', icon: BarChart3, path: '/reports' },
      { name: 'الإعدادات', icon: Settings, path: '/settings' },
    ],
  },
];

export default function Dashboard() {
  const [activeSector, setActiveSector] = useState<string | null>(null);
  const navigate = useNavigate();

  const currentSector = sectors.find(s => s.id === activeSector);

  if (currentSector) {
    const Icon = currentSector.icon;
    return (
      <div className="p-4 md:p-6" dir="rtl">
        {/* Sector Header */}
        <div className="flex items-center gap-3 mb-6">
          <button
            onClick={() => setActiveSector(null)}
            className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
          >
            <ArrowLeft size={16} className="rotate-180" />
          </button>
          <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${currentSector.gradient} flex items-center justify-center`}>
            <Icon className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-black text-gray-900">{currentSector.title}</h1>
            <p className="text-xs text-gray-500">{currentSector.modules.length} وحدة متاحة</p>
          </div>
        </div>

        {/* Modules Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {currentSector.modules.map((mod, i) => {
            const MIcon = mod.icon;
            return (
              <button
                key={i}
                onClick={() => navigate(mod.path)}
                className={`flex flex-col items-center gap-3 p-5 rounded-2xl ${currentSector.bg} ${currentSector.border} border hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 text-center`}
              >
                <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${currentSector.gradient} flex items-center justify-center`}>
                  <MIcon className="w-5 h-5 text-white" />
                </div>
                <span className="text-sm font-bold text-gray-800">{mod.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Main Dashboard - 6 Sectors Grid
  return (
    <div className="p-4 md:p-6" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-black text-gray-900">مركز القيادة</h1>
        <p className="text-sm text-gray-500">اختر القطاع للدخول إلى وحداته التشغيلية</p>
      </div>

      {/* 6 Sectors */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sectors.map(sector => {
          const Icon = sector.icon;
          return (
            <button
              key={sector.id}
              onClick={() => setActiveSector(sector.id)}
              className="group relative overflow-hidden rounded-2xl p-6 text-white text-right hover:shadow-xl hover:-translate-y-1 transition-all duration-300"
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${sector.gradient}`} />
              <div className="absolute top-0 left-0 w-full h-full opacity-10">
                <div className="absolute top-4 left-8 w-20 h-20 bg-white rounded-full blur-2xl group-hover:scale-150 transition-transform duration-500" />
              </div>
              <div className="relative">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black">{sector.title}</h3>
                    <p className="text-white/60 text-xs">{sector.modules.length} وحدة</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sector.modules.slice(0, 4).map((m, i) => (
                    <span key={i} className="text-[10px] bg-white/10 px-2 py-1 rounded-lg border border-white/10">{m.name}</span>
                  ))}
                  {sector.modules.length > 4 && (
                    <span className="text-[10px] bg-white/20 px-2 py-1 rounded-lg font-bold">+{sector.modules.length - 4}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
