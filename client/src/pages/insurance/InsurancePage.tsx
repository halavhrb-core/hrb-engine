import { useState } from "react";
import { Shield, Truck, FileText, CheckCircle, AlertCircle, Clock, DollarSign, Phone } from "lucide-react";

interface PolicyStatus {
  active: boolean;
  policyNumber: string;
  coverage: number;
  expiryDate: string;
  provider: string;
}

interface ShipmentInsurance {
  shipmentId: string;
  cargoValue: number;
  origin: string;
  destination: string;
  status: "pending" | "active" | "claimed" | "expired";
  activatedAt?: string;
  otp?: string;
}

export default function InsurancePage() {
  const [activeTab, setActiveTab] = useState<"overview" | "activate" | "claims" | "policy">("overview");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpValue, setOtpValue] = useState("");
  const [activating, setActivating] = useState(false);

  const policy: PolicyStatus = {
    active: true,
    policyNumber: "HRB-BG-2026-001",
    coverage: 1_000_000,
    expiryDate: "2027-08-09",
    provider: "شركة التعاونية للتأمين",
  };

  const shipments: ShipmentInsurance[] = [
    { shipmentId: "SHP-001", cargoValue: 85000, origin: "الرياض - السلي", destination: "جدة", status: "active", activatedAt: "2026-08-09 09:15" },
    { shipmentId: "SHP-002", cargoValue: 120000, origin: "الرياض", destination: "الدمام", status: "pending" },
    { shipmentId: "SHP-003", cargoValue: 45000, origin: "الرياض", destination: "مكة المكرمة", status: "claimed" },
  ];

  const handleSendOTP = () => {
    setActivating(true);
    setTimeout(() => {
      setOtpSent(true);
      setActivating(false);
    }, 1500);
  };

  const handleVerifyOTP = () => {
    if (otpValue.length === 6) {
      setOtpVerified(true);
    }
  };

  const statusColor = (s: ShipmentInsurance["status"]) => {
    if (s === "active") return "text-green-600 bg-green-50";
    if (s === "pending") return "text-yellow-600 bg-yellow-50";
    if (s === "claimed") return "text-blue-600 bg-blue-50";
    return "text-gray-500 bg-gray-50";
  };

  const statusLabel = (s: ShipmentInsurance["status"]) => {
    if (s === "active") return "مفعّل";
    if (s === "pending") return "في الانتظار";
    if (s === "claimed") return "مطالبة مقدمة";
    return "منتهي";
  };

  return (
    <div className="p-6 max-w-5xl mx-auto" dir="rtl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center">
          <Shield className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">نظام التأمين الذكي</h1>
          <p className="text-sm text-gray-500">وثيقة مسؤولية الناقل البري — سقف التغطية: 1,000,000 ريال</p>
        </div>
        <div className="mr-auto flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-full">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-sm font-medium text-green-700">الوثيقة سارية</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-gray-200">
        {[
          { id: "overview", label: "نظرة عامة" },
          { id: "activate", label: "تفعيل تغطية شحنة" },
          { id: "claims", label: "المطالبات" },
          { id: "policy", label: "تفاصيل الوثيقة" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.id
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "سقف التغطية", value: "1,000,000 ر.س", icon: Shield, color: "blue" },
              { label: "شحنات مؤمّنة اليوم", value: "3", icon: Truck, color: "green" },
              { label: "مطالبات نشطة", value: "1", icon: FileText, color: "yellow" },
              { label: "توفير مقارنة بالتقليدي", value: "٪67", icon: DollarSign, color: "purple" },
            ].map((stat) => (
              <div key={stat.label} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className={`w-8 h-8 rounded-lg bg-${stat.color}-100 flex items-center justify-center mb-2`}>
                  <stat.icon className={`w-4 h-4 text-${stat.color}-600`} />
                </div>
                <div className="text-xl font-bold text-gray-900">{stat.value}</div>
                <div className="text-xs text-gray-500">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Shipments Table */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-semibold text-gray-800">الشحنات المؤمّنة</h2>
              <button
                onClick={() => setActiveTab("activate")}
                className="text-sm text-blue-600 hover:underline"
              >
                + تفعيل شحنة جديدة
              </button>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs">
                <tr>
                  <th className="px-4 py-2 text-right">رقم الشحنة</th>
                  <th className="px-4 py-2 text-right">قيمة البضاعة</th>
                  <th className="px-4 py-2 text-right">المسار</th>
                  <th className="px-4 py-2 text-right">الحالة</th>
                  <th className="px-4 py-2 text-right">وقت التفعيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shipments.map((s) => (
                  <tr key={s.shipmentId} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono font-medium">{s.shipmentId}</td>
                    <td className="px-4 py-3">{s.cargoValue.toLocaleString("ar-SA")} ر.س</td>
                    <td className="px-4 py-3 text-gray-600">{s.origin} ← {s.destination}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(s.status)}`}>
                        {statusLabel(s.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">{s.activatedAt || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Comparison Card */}
          <div className="bg-gradient-to-br from-blue-900 to-blue-700 rounded-xl p-5 text-white">
            <h3 className="font-bold text-lg mb-3">الميزة التنافسية — برق غيث vs التأمين التقليدي</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="bg-white/10 rounded-lg p-3">
                <div className="text-blue-200 text-xs mb-1">التأمين التقليدي</div>
                <ul className="space-y-1 text-white/80">
                  <li>• وثيقة منفصلة لكل شاحنة</li>
                  <li>• مراجعة بشرية لكل مطالبة</li>
                  <li>• توقيع فيزيائي إلزامي</li>
                  <li>• تأخير 24-48 ساعة</li>
                </ul>
              </div>
              <div className="bg-white/20 rounded-lg p-3 border border-white/30">
                <div className="text-yellow-300 text-xs mb-1 font-semibold">منصة HRB — برق غيث ✦</div>
                <ul className="space-y-1">
                  <li>• وثيقة سنوية مفتوحة بسقف 1M</li>
                  <li>• تفعيل آلي عبر API في ثوانٍ</li>
                  <li>• OTP مشفر لنقل المسؤولية</li>
                  <li>• تغطية فورية مع GPS</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Activate Tab */}
      {activeTab === "activate" && (
        <div className="max-w-lg mx-auto">
          <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
            <h2 className="font-bold text-lg text-gray-900">تفعيل تغطية شحنة جديدة</h2>
            <p className="text-sm text-gray-500">
              يتم تفعيل التغطية التأمينية آلياً بمجرد التحقق من بيانات الشحنة وإرسال OTP للمالك.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">رقم الشحنة</label>
                <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="SHP-XXX" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">قيمة البضاعة (ريال)</label>
                <input type="number" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="مثال: 150000" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-1">نقطة الانطلاق</label>
                  <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="الرياض - السلي" />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-1">الوجهة</label>
                  <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="جدة" />
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">جوال المالك / المستلم</label>
                <div className="flex gap-2">
                  <input className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="05xxxxxxxx" />
                  <button
                    onClick={handleSendOTP}
                    disabled={activating}
                    className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
                  >
                    <Phone className="w-4 h-4" />
                    {activating ? "جاري الإرسال..." : "إرسال OTP"}
                  </button>
                </div>
              </div>

              {otpSent && !otpVerified && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-center gap-2 text-blue-700 text-sm font-medium">
                    <Clock className="w-4 h-4" />
                    تم إرسال رمز OTP المشفر إلى جوال المالك
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={otpValue}
                      onChange={(e) => setOtpValue(e.target.value)}
                      maxLength={6}
                      className="flex-1 border border-blue-300 rounded-lg px-3 py-2 text-sm text-center tracking-widest font-mono"
                      placeholder="000000"
                    />
                    <button
                      onClick={handleVerifyOTP}
                      className="px-4 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700"
                    >
                      تحقق
                    </button>
                  </div>
                </div>
              )}

              {otpVerified && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <div>
                    <div className="text-green-700 font-semibold text-sm">تم التحقق بنجاح!</div>
                    <div className="text-green-600 text-xs">التغطية التأمينية مفعّلة — رقم الوثيقة: HRB-BG-2026-001</div>
                  </div>
                </div>
              )}
            </div>

            <button
              disabled={!otpVerified}
              className="w-full py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              تفعيل التغطية التأمينية الآن
            </button>
          </div>
        </div>
      )}

      {/* Claims Tab */}
      {activeTab === "claims" && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-yellow-600 mt-0.5" />
            <div>
              <div className="font-semibold text-yellow-800 text-sm">مطالبة نشطة — SHP-003</div>
              <div className="text-yellow-700 text-xs mt-1">قيمة المطالبة: 45,000 ر.س — قيد المراجعة من شركة التعاونية</div>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-5 text-center text-gray-400">
            <FileText className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">لا توجد مطالبات أخرى</p>
            <p className="text-xs mt-1">يمكنك تقديم مطالبة جديدة من صفحة الشحنات</p>
          </div>
        </div>
      )}

      {/* Policy Tab */}
      {activeTab === "policy" && (
        <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
          {[
            { label: "رقم الوثيقة", value: policy.policyNumber },
            { label: "شركة التأمين", value: policy.provider },
            { label: "نوع الوثيقة", value: "مسؤولية الناقل البري المفتوحة (Carrier's Liability)" },
            { label: "سقف التغطية الإجمالي", value: "1,000,000 ريال سعودي" },
            { label: "سقف التغطية للحملة الواحدة", value: "250,000 ريال سعودي" },
            { label: "نطاق التغطية", value: "النقل للغير + النقل الخاص (برق غيث)" },
            { label: "تاريخ الانتهاء", value: policy.expiryDate },
            { label: "الحالة", value: "سارية ومفعّلة" },
            { label: "التكامل مع HRB", value: "API تلقائي عبر n8n — تفعيل فوري" },
            { label: "الامتثال", value: "هيئة التأمين السعودية — SAMA" },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between px-5 py-3">
              <span className="text-sm text-gray-500">{row.label}</span>
              <span className="text-sm font-medium text-gray-900">{row.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
