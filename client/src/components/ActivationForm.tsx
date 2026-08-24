import { useState } from "react";
import { CheckCircle, AlertCircle } from "lucide-react";

interface ActivationFormProps {
  type: "client" | "vehicle" | "driver" | "device" | "warehouse" | "camera";
  onComplete: (data: Record<string, string>) => void;
  onCancel: () => void;
}

const formConfigs: Record<
  string,
  {
    title: string;
    fields: { key: string; label: string; placeholder: string; type: string }[];
  }
> = {
  client: {
    title: "تسجيل عميل جديد (طرف ثالث)",
    fields: [
      {
        key: "company_name",
        label: "اسم شركة العميل",
        placeholder: "اسم الشركة المستفيدة من خدمة النقل",
        type: "text",
      },
      {
        key: "cr_number",
        label: "رقم السجل التجاري",
        placeholder: "1010XXXXXX",
        type: "text",
      },
      {
        key: "national_id",
        label: "رقم الهوية / الإقامة (المفوّض)",
        placeholder: "1XXXXXXXXX",
        type: "text",
      },
      {
        key: "phone",
        label: "رقم الجوال",
        placeholder: "05XXXXXXXX",
        type: "tel",
      },
      {
        key: "email",
        label: "البريد الإلكتروني",
        placeholder: "info@company.sa",
        type: "email",
      },
      { key: "city", label: "المدينة", placeholder: "الرياض", type: "text" },
      {
        key: "address",
        label: "العنوان التفصيلي",
        placeholder: "حي السلي، شارع...",
        type: "text",
      },
    ],
  },
  vehicle: {
    title: "تسجيل مركبة جديدة",
    fields: [
      {
        key: "plate_number",
        label: "رقم اللوحة",
        placeholder: "أ ب ج 1234",
        type: "text",
      },
      {
        key: "registration_number",
        label: "رقم الاستمارة",
        placeholder: "XXXXXXXXXX",
        type: "text",
      },
      {
        key: "vehicle_type",
        label: "نوع المركبة",
        placeholder: "شاحنة / مقطورة / بيك أب",
        type: "text",
      },
      {
        key: "brand",
        label: "الشركة المصنعة",
        placeholder: "مرسيدس / مان / فولفو",
        type: "text",
      },
      { key: "year", label: "سنة الصنع", placeholder: "2024", type: "number" },
      {
        key: "chassis",
        label: "رقم الشاصي (VIN)",
        placeholder: "WDBXXXXXXXXXX",
        type: "text",
      },
      {
        key: "gps_device_id",
        label: "معرّف جهاز GPS",
        placeholder: "GPS-XXXX أو مسح بالباركود",
        type: "text",
      },
    ],
  },
  driver: {
    title: "تسجيل سائق جديد",
    fields: [
      {
        key: "name",
        label: "الاسم الكامل",
        placeholder: "الاسم رباعي",
        type: "text",
      },
      {
        key: "national_id",
        label: "رقم الهوية / الإقامة",
        placeholder: "1XXXXXXXXX أو 2XXXXXXXXX",
        type: "text",
      },
      {
        key: "phone",
        label: "رقم الجوال",
        placeholder: "05XXXXXXXX",
        type: "tel",
      },
      {
        key: "license_number",
        label: "رقم رخصة القيادة",
        placeholder: "XXXXXXXXXX",
        type: "text",
      },
      {
        key: "license_type",
        label: "نوع الرخصة",
        placeholder: "عامة / خاصة / نقل ثقيل",
        type: "text",
      },
      {
        key: "license_expiry",
        label: "تاريخ انتهاء الرخصة",
        placeholder: "YYYY-MM-DD",
        type: "date",
      },
    ],
  },
  device: {
    title: "ربط جهاز IoT جديد",
    fields: [
      {
        key: "device_serial",
        label: "الرقم التسلسلي",
        placeholder: "DEV-XXXX-XXXX",
        type: "text",
      },
      {
        key: "device_type",
        label: "نوع الجهاز",
        placeholder: "GPS / حساس حرارة / حساس رطوبة / كاميرا",
        type: "text",
      },
      {
        key: "sim_number",
        label: "رقم شريحة البيانات",
        placeholder: "089XXXXXXXXXXXXXXXX",
        type: "text",
      },
      {
        key: "assigned_to",
        label: "مرتبط بـ (مركبة/مستودع)",
        placeholder: "رقم اللوحة أو اسم المستودع",
        type: "text",
      },
    ],
  },
  warehouse: {
    title: "تسجيل مستودع / موقع جديد",
    fields: [
      {
        key: "name",
        label: "اسم المستودع / الموقع",
        placeholder: "مستودع السلي الرئيسي",
        type: "text",
      },
      {
        key: "type",
        label: "النوع",
        placeholder: "مستودع / مصنع / مزرعة / فرع / متجر",
        type: "text",
      },
      { key: "city", label: "المدينة", placeholder: "الرياض", type: "text" },
      {
        key: "address",
        label: "العنوان",
        placeholder: "حي السلي، شارع...",
        type: "text",
      },
      {
        key: "latitude",
        label: "خط العرض",
        placeholder: "24.XXXXXX",
        type: "text",
      },
      {
        key: "longitude",
        label: "خط الطول",
        placeholder: "46.XXXXXX",
        type: "text",
      },
      {
        key: "capacity",
        label: "السعة التخزينية",
        placeholder: "1000 طن / 500 بالتة",
        type: "text",
      },
    ],
  },
  camera: {
    title: "ربط كاميرا جديدة",
    fields: [
      {
        key: "camera_name",
        label: "اسم الكاميرا",
        placeholder: "كاميرا بوابة المستودع",
        type: "text",
      },
      {
        key: "camera_type",
        label: "النوع",
        placeholder: "CCTV / ANPR / Dashcam",
        type: "text",
      },
      {
        key: "ip_address",
        label: "عنوان IP",
        placeholder: "192.168.1.XXX",
        type: "text",
      },
      {
        key: "serial_number",
        label: "الرقم التسلسلي",
        placeholder: "CAM-XXXX",
        type: "text",
      },
      {
        key: "location",
        label: "الموقع",
        placeholder: "بوابة الدخول / خط الإنتاج",
        type: "text",
      },
      {
        key: "rtsp_url",
        label: "رابط البث RTSP",
        placeholder: "rtsp://user:pass@ip:port/stream",
        type: "text",
      },
    ],
  },
};

export default function ActivationForm({
  type,
  onComplete,
  onCancel,
}: ActivationFormProps) {
  const config = formConfigs[type] || formConfigs.client;
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleChange = (key: string, value: string) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => prev.filter((e) => e !== key));
  };

  const handleSubmit = async () => {
    // Validate required fields
    const missing = config.fields
      .filter((f) => !formData[f.key]?.trim())
      .map((f) => f.key);
    if (missing.length > 0) {
      setErrors(missing);
      return;
    }

    try {
      const res = await fetch(`/api/v1/activation/${type}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        setSubmitted(true);
        setTimeout(() => onComplete(formData), 1500);
      } else {
        const data = await res.json().catch(() => ({}));
        setErrors(["server"]);
        alert(data.detail || "فشل في حفظ البيانات. يرجى المحاولة مرة أخرى.");
      }
    } catch (e) {
      setErrors(["network"]);
      alert("خطأ في الاتصال بالخادم. تأكد من اتصالك بالإنترنت.");
    }
  };

  if (submitted) {
    return (
      <div
        className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4"
        dir="rtl"
      >
        <div className="bg-white rounded-2xl p-6 w-full max-w-md text-center space-y-4 animate-fade-in">
          <div className="w-16 h-16 mx-auto rounded-full bg-[#34C75915] flex items-center justify-center">
            <CheckCircle size={32} className="text-[#34C759]" />
          </div>
          <h3 className="text-lg font-bold text-[#0A0A0A]">تم التسجيل بنجاح</h3>
          <p className="text-sm text-[#6B7280]">
            تم حفظ البيانات وإرسال طلب التفعيل
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white rounded-2xl p-5 w-full max-w-md text-right space-y-4 my-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0A0A0A]">{config.title}</h3>
          <button
            onClick={onCancel}
            className="text-[#6B7280] hover:text-[#FF3B30] text-lg font-bold"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {config.fields.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-semibold text-[#374151] mb-1">
                {field.label} <span className="text-[#FF3B30]">*</span>
              </label>
              <input
                type={field.type}
                value={formData[field.key] || ""}
                onChange={(e) => handleChange(field.key, e.target.value)}
                placeholder={field.placeholder}
                className={`w-full p-3 min-h-[48px] border rounded-xl text-sm outline-none transition-all ${
                  errors.includes(field.key)
                    ? "border-[#FF3B30] bg-[#FF3B3008] focus:ring-2 focus:ring-[#FF3B30]"
                    : "border-gray-200 focus:ring-2 focus:ring-[#0052CC] focus:border-[#0052CC]"
                }`}
              />
              {errors.includes(field.key) && (
                <p className="text-[10px] text-[#FF3B30] mt-1 flex items-center gap-1">
                  <AlertCircle size={10} /> هذا الحقل مطلوب
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            onClick={handleSubmit}
            className="flex-1 py-3.5 min-h-[48px] bg-[#0052CC] hover:bg-[#003d99] text-white font-bold rounded-xl shadow-lg transition-all text-sm"
          >
            تأكيد وتفعيل
          </button>
          <button
            onClick={onCancel}
            className="px-4 py-3.5 min-h-[48px] bg-gray-100 text-[#6B7280] font-bold rounded-xl text-sm"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
