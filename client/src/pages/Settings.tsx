import { Shield, Database, Bell, Globe, Lock } from 'lucide-react'

export default function Settings() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">الإعدادات</h2>
        <p className="text-text-muted text-sm mt-1">إعدادات المنصة والأمان</p>
      </div>

      {/* Settings Sections */}
      <div className="space-y-3">
        {/* Company Info */}
        <div className="bg-surface-light rounded-xl p-4 border border-border">
          <div className="flex items-center gap-3 mb-4">
            <Globe size={20} className="text-primary-light" />
            <h3 className="text-sm font-semibold text-white">معلومات الشركة</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-text-muted block mb-1">اسم الشركة</label>
              <input
                type="text"
                value="شركة برق غيث لإدارة الأعمال"
                readOnly
                className="w-full bg-surface border border-border rounded-lg py-2 px-3 text-sm text-text"
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">السجل التجاري</label>
              <input
                type="text"
                value="XXXXXXXXXX"
                readOnly
                className="w-full bg-surface border border-border rounded-lg py-2 px-3 text-sm text-text"
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">المقر</label>
              <input
                type="text"
                value="حي السلي — الرياض"
                readOnly
                className="w-full bg-surface border border-border rounded-lg py-2 px-3 text-sm text-text"
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">نوع الترخيص</label>
              <input
                type="text"
                value="نقل البضائع للغير + نقل خاص"
                readOnly
                className="w-full bg-surface border border-border rounded-lg py-2 px-3 text-sm text-text"
              />
            </div>
          </div>
        </div>

        {/* Security */}
        <div className="bg-surface-light rounded-xl p-4 border border-border">
          <div className="flex items-center gap-3 mb-4">
            <Shield size={20} className="text-primary-light" />
            <h3 className="text-sm font-semibold text-white">الأمان والامتثال</h3>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-success" />
                <span className="text-sm text-white">تشفير AES-256</span>
              </div>
              <span className="text-xs text-success">مفعّل</span>
            </div>
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <div className="flex items-center gap-2">
                <Database size={16} className="text-success" />
                <span className="text-sm text-white">عزل المستأجرين (Tenant Isolation)</span>
              </div>
              <span className="text-xs text-success">مفعّل</span>
            </div>
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <div className="flex items-center gap-2">
                <Shield size={16} className="text-success" />
                <span className="text-sm text-white">امتثال PDPL (سدايا)</span>
              </div>
              <span className="text-xs text-success">متوافق</span>
            </div>
          </div>
        </div>

        {/* Notifications */}
        <div className="bg-surface-light rounded-xl p-4 border border-border">
          <div className="flex items-center gap-3 mb-4">
            <Bell size={20} className="text-primary-light" />
            <h3 className="text-sm font-semibold text-white">الإشعارات</h3>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <span className="text-sm text-white">إشعارات الشحنات</span>
              <div className="w-10 h-5 bg-primary rounded-full relative cursor-pointer">
                <div className="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full"></div>
              </div>
            </div>
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <span className="text-sm text-white">تنبيهات الصيانة</span>
              <div className="w-10 h-5 bg-primary rounded-full relative cursor-pointer">
                <div className="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full"></div>
              </div>
            </div>
            <div className="flex items-center justify-between p-3 bg-surface rounded-lg">
              <span className="text-sm text-white">تقارير يومية</span>
              <div className="w-10 h-5 bg-surface-lighter rounded-full relative cursor-pointer">
                <div className="absolute right-0.5 top-0.5 w-4 h-4 bg-text-muted rounded-full"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
