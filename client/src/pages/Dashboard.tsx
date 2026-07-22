import { Shield, Truck, Package, MapPin, Users, Calculator, HardHat, FolderOpen, Warehouse, Activity } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import LiveMap, { type MapVehicle, type MapGeofence } from '../components/LiveMap'

const kpis = [
  { label: 'المركبات النشطة', value: '12', icon: Truck, color: 'bg-blue-500' },
  { label: 'الشحنات الجارية', value: '28', icon: Package, color: 'bg-green-500' },
  { label: 'الموظفون', value: '42', icon: Users, color: 'bg-purple-500' },
  { label: 'المشاريع النشطة', value: '4', icon: HardHat, color: 'bg-amber-500' },
]

const platforms = [
  { path: '/logistics/shipments', label: 'اللوجستيات', icon: Truck, color: 'bg-blue-600', desc: 'شحنات • رحلات • أسطول' },
  { path: '/accounting', label: 'المحاسبة', icon: Calculator, color: 'bg-emerald-600', desc: 'قيود • فواتير • بنوك' },
  { path: '/projects', label: 'المشاريع', icon: HardHat, color: 'bg-amber-600', desc: 'عقود • مستخلصات • جودة' },
  { path: '/hr', label: 'الموارد البشرية', icon: Users, color: 'bg-purple-600', desc: 'موظفون • رواتب • حضور' },
  { path: '/documents', label: 'المستندات', icon: FolderOpen, color: 'bg-rose-600', desc: 'أرشيف • موافقات • بحث' },
  { path: '/warehouse', label: 'المستودعات', icon: Warehouse, color: 'bg-cyan-600', desc: 'أصناف • حركات • جرد' },
  { path: '/crm', label: 'العملاء', icon: Users, color: 'bg-indigo-600', desc: 'عقود • عروض • شكاوى' },
  { path: '/admin', label: 'الإدارة', icon: Shield, color: 'bg-gray-700', desc: 'مستخدمون • أدوار • تدقيق' },
]

const mapVehicles: MapVehicle[] = [
  { id: 'v1', plate: 'أ ب ج 1234', driver: 'أحمد', status: 'moving', lat: 24.7136, lng: 46.6753, speed: 85, lastUpdate: 'الآن', origin: { lat: 24.62, lng: 46.75, name: 'السلي' }, destination: { lat: 21.49, lng: 39.19, name: 'جدة' } },
  { id: 'v2', plate: 'د هـ و 5678', driver: 'خالد', status: 'moving', lat: 23.5, lng: 44.0, speed: 110, lastUpdate: 'الآن', origin: { lat: 24.7, lng: 46.7, name: 'الرياض' }, destination: { lat: 18.22, lng: 42.5, name: 'أبها' } },
  { id: 'v3', plate: 'ز ح ط 9012', driver: 'سعد', status: 'idle', lat: 26.42, lng: 50.09, speed: 0, lastUpdate: 'منذ 5 دقائق' },
]

const mapGeofences: MapGeofence[] = [
  { id: 'gf1', name: 'مستودع السلي', lat: 24.62, lng: 46.75, radius: 500, type: 'warehouse' },
]

export default function Dashboard() {
  return (
    <div className="space-y-6">
      {/* Insurance Banner */}
      <div className="bg-gradient-to-l from-blue-700 to-blue-900 rounded-xl p-4 text-white">
        <div className="flex items-center gap-3">
          <Shield className="w-8 h-8 text-blue-200" />
          <div>
            <h3 className="font-bold text-sm">تأمين بضائع — مليون ريال</h3>
            <p className="text-blue-200 text-xs">وثيقة مسؤولية الناقل البري المفتوحة — نشطة</p>
          </div>
          <div className="mr-auto text-left">
            <p className="text-2xl font-bold">1,000,000</p>
            <p className="text-blue-200 text-xs">ريال سعودي</p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
            <div className={`w-9 h-9 ${k.color} rounded-lg flex items-center justify-center mb-2`}>
              <k.icon className="w-5 h-5 text-white" />
            </div>
            <p className="text-2xl font-bold text-gray-900">{k.value}</p>
            <p className="text-xs text-gray-500">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Live Map Preview */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            <h3 className="font-semibold text-gray-800 text-sm">التتبع المباشر</h3>
          </div>
          <NavLink to="/logistics/tracking" className="text-xs text-blue-600 hover:underline">عرض الكل</NavLink>
        </div>
        <LiveMap vehicles={mapVehicles} geofences={mapGeofences} className="h-[250px] lg:h-[350px]" />
      </div>

      {/* Platform Grid */}
      <div>
        <h3 className="font-semibold text-gray-800 mb-3">المنصات</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {platforms.map((p) => (
            <NavLink key={p.path} to={p.path} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 ${p.color} rounded-lg flex items-center justify-center mb-2`}>
                <p.icon className="w-5 h-5 text-white" />
              </div>
              <p className="font-semibold text-sm text-gray-800">{p.label}</p>
              <p className="text-xs text-gray-400 mt-0.5">{p.desc}</p>
            </NavLink>
          ))}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <div className="flex items-center gap-2 mb-3">
          <Activity className="w-4 h-4 text-blue-600" />
          <h3 className="font-semibold text-gray-800 text-sm">آخر الأحداث</h3>
        </div>
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 p-2 bg-gray-50 rounded">
            <span className="w-2 h-2 rounded-full bg-green-500"></span>
            <span className="text-gray-600">تم تسليم الشحنة SH-D4E5F6 — الدمام → الرياض</span>
            <span className="mr-auto text-xs text-gray-400">منذ 15 دقيقة</span>
          </div>
          <div className="flex items-center gap-2 p-2 bg-gray-50 rounded">
            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
            <span className="text-gray-600">انطلاق رحلة T-007 — الرياض → أبها</span>
            <span className="mr-auto text-xs text-gray-400">منذ 30 دقيقة</span>
          </div>
          <div className="flex items-center gap-2 p-2 bg-gray-50 rounded">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            <span className="text-gray-600">تنبيه: مركبة ز ح ط 9012 خارج النطاق الجغرافي</span>
            <span className="mr-auto text-xs text-gray-400">منذ 45 دقيقة</span>
          </div>
        </div>
      </div>
    </div>
  )
}
