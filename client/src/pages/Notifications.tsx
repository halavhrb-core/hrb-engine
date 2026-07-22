import { Bell, Package, AlertTriangle, CheckCircle, Truck } from 'lucide-react'

const notifications = [
  { id: 1, title: 'شحنة SH-A1B2C3 تم تسليمها', body: 'تم تأكيد التسليم بنجاح عبر OTP', icon: CheckCircle, color: 'text-green-600 bg-green-50', time: 'منذ 5 دقائق', read: false },
  { id: 2, title: 'حادث مروري — INC-001', body: 'تم الإبلاغ عن حادث على طريق الرياض-جدة', icon: AlertTriangle, color: 'text-red-600 bg-red-50', time: 'منذ 30 دقيقة', read: false },
  { id: 3, title: 'طلب نقل جديد — TR-J0K1L2', body: 'مجموعة بن داود طلبت نقل 8 طن إلى أبها', icon: Package, color: 'text-blue-600 bg-blue-50', time: 'منذ ساعة', read: true },
  { id: 4, title: 'مركبة أ ب ج 1234 — صيانة مجدولة', body: 'موعد الصيانة الدورية غداً', icon: Truck, color: 'text-amber-600 bg-amber-50', time: 'منذ 3 ساعات', read: true },
  { id: 5, title: 'شحنة SH-D4E5F6 — تم الاستلام', body: 'تم تأكيد استلام الشحنة من المرسل', icon: CheckCircle, color: 'text-green-600 bg-green-50', time: 'أمس', read: true },
]

export default function Notifications() {
  const unread = notifications.filter(n => !n.read).length

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-800">الإشعارات</h2>
          {unread > 0 && (
            <span className="bg-red-500 text-white text-xs px-2 py-0.5 rounded-full">{unread}</span>
          )}
        </div>
        <button className="text-sm text-blue-600 hover:underline">تحديد الكل كمقروء</button>
      </div>

      <div className="space-y-2">
        {notifications.map((n) => (
          <div key={n.id} className={`bg-white rounded-xl border shadow-sm p-4 flex items-start gap-3 transition-colors ${!n.read ? 'border-blue-200 bg-blue-50/30' : 'border-gray-100'}`}>
            <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${n.color}`}>
              <n.icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between">
                <p className={`text-sm font-medium ${!n.read ? 'text-gray-900' : 'text-gray-700'}`}>{n.title}</p>
                <span className="text-xs text-gray-400 flex-shrink-0 mr-2">{n.time}</span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">{n.body}</p>
            </div>
            {!n.read && <div className="w-2 h-2 rounded-full bg-blue-600 flex-shrink-0 mt-2"></div>}
          </div>
        ))}
      </div>
    </div>
  )
}
