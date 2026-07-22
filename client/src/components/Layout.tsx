import { Outlet, NavLink, useLocation } from 'react-router-dom'
import { useState } from 'react'
import {
  LayoutDashboard, Truck, Package, Users, MapPin, Bell,
  Menu, X, Shield, Building2, Calculator,
  Boxes, Activity, ChevronDown, BarChart3, AlertTriangle,
  Plug, HardHat, User
} from 'lucide-react'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import VoiceCommand from './VoiceCommand'
import LanguageSwitcher from './LanguageSwitcher'

interface NavGroup {
  id: string
  label: string
  icon: any
  items: { path: string; label: string }[]
}

const navGroups: NavGroup[] = [
  { id: 'command', label: 'مركز القيادة', icon: LayoutDashboard, items: [
    { path: '/', label: 'لوحة القيادة' },
  ]},
  { id: 'logistics', label: 'اللوجستيات', icon: Truck, items: [
    { path: '/logistics/shipments', label: 'الشحنات' },
    { path: '/logistics/trips', label: 'الرحلات' },
    { path: '/logistics/tracking', label: 'التتبع' },
    { path: '/logistics/fleet', label: 'الأسطول' },
    { path: '/logistics/drivers', label: 'السائقون' },
    { path: '/logistics/customers', label: 'العملاء' },
    { path: '/logistics/transport-requests', label: 'طلبات النقل' },
    { path: '/logistics/incidents', label: 'الحوادث' },
    { path: '/logistics/expenses', label: 'المصروفات' },
  ]},
  { id: 'locations', label: 'المواقع', icon: Building2, items: [
    { path: '/locations', label: 'لوحة المواقع' },
    { path: '/locations/factories', label: 'المصانع' },
    { path: '/locations/farms', label: 'المزارع' },
    { path: '/locations/warehouses', label: 'المستودعات' },
    { path: '/locations/branches', label: 'الفروع' },
    { path: '/locations/stores', label: 'المتاجر' },
  ]},
  { id: 'inventory', label: 'المخزون', icon: Boxes, items: [
    { path: '/inventory', label: 'لوحة المخزون' },
    { path: '/inventory/items', label: 'الأصناف' },
    { path: '/inventory/movements', label: 'الحركات' },
    { path: '/inventory/count', label: 'الجرد' },
    { path: '/inventory/spare-parts', label: 'قطع الغيار' },
    { path: '/inventory/dead-stock', label: 'المخزون الراكد' },
  ]},
  { id: 'monitoring', label: 'المراقبة', icon: Activity, items: [
    { path: '/monitoring', label: 'غرفة المراقبة' },
    { path: '/monitoring/sensors', label: 'الحساسات IoT' },
    { path: '/monitoring/cameras', label: 'الكاميرات' },
    { path: '/monitoring/goods', label: 'البضائع' },
  ]},
  { id: 'accounting', label: 'المحاسبة', icon: Calculator, items: [
    { path: '/accounting', label: 'لوحة المالية' },
    { path: '/accounting/chart-of-accounts', label: 'دليل الحسابات' },
    { path: '/accounting/journal-entries', label: 'القيود اليومية' },
    { path: '/accounting/invoices', label: 'الفواتير' },
    { path: '/accounting/banks', label: 'البنوك' },
    { path: '/accounting/tax-zakat', label: 'الضرائب والزكاة' },
  ]},
  { id: 'projects', label: 'المشاريع', icon: HardHat, items: [
    { path: '/projects', label: 'لوحة المشاريع' },
    { path: '/projects/contracts', label: 'العقود' },
    { path: '/projects/progress-claims', label: 'المستخلصات' },
  ]},
  { id: 'hr', label: 'الموارد البشرية', icon: Users, items: [
    { path: '/hr', label: 'لوحة HR' },
    { path: '/hr/employees', label: 'الموظفون' },
    { path: '/hr/payroll', label: 'الرواتب' },
    { path: '/hr/attendance', label: 'الحضور' },
  ]},
  { id: 'analytics', label: 'التحليلات', icon: BarChart3, items: [
    { path: '/analytics', label: 'لوحة التحليلات' },
  ]},
  { id: 'alerts', label: 'التنبيهات', icon: AlertTriangle, items: [
    { path: '/alerts', label: 'مركز التنبيهات' },
  ]},
  { id: 'integrations', label: 'التكاملات', icon: Plug, items: [
    { path: '/integrations', label: 'التكاملات' },
  ]},
  { id: 'pricing', label: 'التسعير والباقات', icon: Calculator, items: [
    { path: '/pricing', label: 'حاسبة التسعير' },
    { path: '/templates', label: 'القوالب القطاعية' },
  ]},
  { id: 'admin', label: 'الإدارة', icon: Shield, items: [
    { path: '/admin', label: 'لوحة الإدارة' },
    { path: '/admin/users', label: 'المستخدمون' },
    { path: '/admin/roles', label: 'الأدوار' },
    { path: '/settings', label: 'الإعدادات' },
  ]},
]

const bottomTabs = [
  { path: '/', icon: LayoutDashboard, label: 'الرئيسية' },
  { path: '/logistics/shipments', icon: Package, label: 'العمليات' },
  { path: '/logistics/tracking', icon: MapPin, label: 'الخريطة' },
  { path: '/alerts', icon: Bell, label: 'التنبيهات' },
  { path: '/settings', icon: User, label: 'حسابي' },
]

export default function Layout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['command', 'logistics'])
  const location = useLocation()

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id])
  }

  const isGroupActive = (group: NavGroup) => {
    return group.items.some(item => location.pathname === item.path || location.pathname.startsWith(item.path + '/'))
  }

  const currentTitle = (() => {
    for (const g of navGroups) {
      const item = g.items.find(i => i.path === location.pathname)
      if (item) return item.label
    }
    return 'HRB ENGINE'
  })()

  return (
    <div className="app-shell" dir="rtl">
      {/* Header */}
      <header className="app-header">
        <button onClick={() => setDrawerOpen(true)} className="p-2 -mr-2 rounded-xl lg:hidden active:bg-gray-100">
          <Menu className="w-5 h-5" style={{ color: 'var(--color-text)' }} />
        </button>
        <h1 className="text-sm font-bold mr-3 lg:mr-0" style={{ color: 'var(--color-text)' }}>{currentTitle}</h1>
        <div className="mr-auto flex items-center gap-1">
          <VoiceCommand />
          <LanguageSwitcher />
          <NavLink to="/alerts" className="relative p-2 rounded-xl active:bg-gray-100">
            <Bell className="w-5 h-5" style={{ color: 'var(--color-text-secondary)' }} />
            <span className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full" style={{ background: 'var(--color-danger)' }}></span>
          </NavLink>
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold" style={{ background: 'var(--color-primary)' }}>ب</div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 overflow-y-auto border-l" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <div className="p-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'var(--color-primary)' }}>
                <Truck className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>HRB ENGINE</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-secondary)' }}>برق غيث اللوجستية</p>
              </div>
            </div>
          </div>
          <div className="p-2 border-b" style={{ borderColor: 'var(--color-border)' }}>
            <WorkspaceSwitcher />
          </div>
          <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
            {navGroups.map((group) => {
              const active = isGroupActive(group)
              const expanded = expandedGroups.includes(group.id)
              return (
                <div key={group.id}>
                  <button
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm transition-colors"
                    style={{
                      background: active ? 'rgba(30,64,175,0.06)' : 'transparent',
                      color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    <group.icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1 text-right">{group.label}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                  {expanded && (
                    <div className="mr-7 mt-0.5 space-y-0.5">
                      {group.items.map((item) => (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          end={item.path === '/'}
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-xs transition-colors ${isActive ? 'font-semibold' : ''}`
                          }
                          style={({ isActive }) => ({
                            background: isActive ? 'rgba(30,64,175,0.08)' : 'transparent',
                            color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                          })}
                        >
                          {item.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>
          <div className="p-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--color-success)' }}>
              <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--color-success)' }}></div>
              <span>تأمين 1,000,000 ر.س — نشط</span>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="app-content flex-1 hide-scrollbar">
          <Outlet />
        </main>
      </div>

      {/* Bottom Navigation (Mobile) */}
      <nav className="app-bottom-nav lg:hidden">
        {bottomTabs.map((tab) => (
          <NavLink
            key={tab.path}
            to={tab.path}
            end={tab.path === '/'}
            className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}
          >
            <tab.icon className="w-5 h-5" />
            <span className="bottom-tab-label">{tab.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-overlay lg:hidden" onClick={() => setDrawerOpen(false)} />
          <div className="drawer-panel lg:hidden">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'var(--color-primary)' }}>
                  <Truck className="w-4 h-4 text-white" />
                </div>
                <span className="text-sm font-bold" style={{ color: 'var(--color-text)' }}>HRB ENGINE</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-2 rounded-xl active:bg-gray-100">
                <X className="w-5 h-5" style={{ color: 'var(--color-text-secondary)' }} />
              </button>
            </div>
            <nav className="space-y-0.5">
              {navGroups.map((group) => {
                const active = isGroupActive(group)
                const expanded = expandedGroups.includes(group.id)
                return (
                  <div key={group.id}>
                    <button
                      onClick={() => toggleGroup(group.id)}
                      className="w-full flex items-center gap-2 px-3 py-3 rounded-xl text-sm"
                      style={{ color: active ? 'var(--color-primary)' : 'var(--color-text-secondary)', fontWeight: active ? 600 : 400 }}
                    >
                      <group.icon className="w-4 h-4" />
                      <span className="flex-1 text-right">{group.label}</span>
                      <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                    {expanded && (
                      <div className="mr-8 space-y-0.5">
                        {group.items.map((item) => (
                          <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === '/'}
                            onClick={() => setDrawerOpen(false)}
                            className={({ isActive }) =>
                              `block px-3 py-2.5 rounded-lg text-xs ${isActive ? 'font-semibold' : ''}`
                            }
                            style={({ isActive }) => ({
                              color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                              background: isActive ? 'rgba(30,64,175,0.06)' : 'transparent',
                            })}
                          >
                            {item.label}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </nav>
          </div>
        </>
      )}
    </div>
  )
}
