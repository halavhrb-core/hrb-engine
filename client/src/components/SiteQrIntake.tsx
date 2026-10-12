import { useEffect, useState } from "react";
import BarcodeScanner from "./BarcodeScanner";
import { classifySiteQr, type SiteQrResult } from "@shared/site-qr";
/** Intake is local only. Provider authorization must be implemented before any vendor-token exchange. */
export default function SiteQrIntake() {
  const [result, setResult] = useState<SiteQrResult | null>(null);
  const read = (value: string) => setResult(classifySiteQr(value));
  useEffect(() => {
    if (!result) return;
    const timeout = setTimeout(() => setResult(null), 60000);
    return () => clearTimeout(timeout);
  }, [result]);
  return (
    <section
      className="space-y-3 rounded-xl border p-4"
      aria-label="استقبال رمز الربط"
    >
      <h2 className="font-bold">استقبال QR أو دعوة ربط</h2>
      <p className="text-sm">
        امسح من جهاز آخر، أو اختر صورة موجودة على هذا الهاتف. لا تحتاج كمبيوترًا
        لقراءة الرمز.
      </p>
      <BarcodeScanner
        qrOnly
        label="ماسح QR للربط"
        placeholder="الصق رابط الدعوة أو محتوى QR"
        onScan={read}
        onImageScan={read}
      />
      {result && (
        <div role="status" className="space-y-2 rounded-xl border bg-white p-3">
          {result.kind === "HRB_INVITATION" ? (
            <>
              <strong>صيغة دعوة HRB صحيحة؛ صلاحيتها لم تُتحقق بعد</strong>
              <p>
                راجع الدعوة بحساب المؤسسة. يتحقق الخادم من الانتهاء وملكية
                المؤسسة والموافقة قبل بدء أي بث.
              </p>
              <a
                href={result.path}
                className="inline-block rounded-lg bg-blue-700 p-3 text-white"
              >
                مراجعة دعوة HRB
              </a>
            </>
          ) : (
            <>
              <strong>
                {result.kind === "HIK_CONNECT"
                  ? "رابط تابع لنطاق Hik-Connect؛ ليس دعوة HRB"
                  : result.kind === "INVALID"
                    ? "الرمز غير مقبول كدعوة ربط آمنة"
                    : "قُرئ الرمز لكنه ليس دعوة HRB مدعومة"}
              </strong>
              <p>
                رمز مشاركة Hik-Connect يُستخدم داخل منظومة الشركة. استيراد
                كاميراتها إلى HRB يحتاج موصل الشركة وتفويضًا معتمدًا؛ هذا الموصل
                غير مفعّل حاليًا. لم تُربط كاميرا ولم تُحفظ بيانات هذا الرمز.
              </p>
              <p>
                لا ننشئ اتصالًا بديلًا أو نفتح روابط خارجية تلقائيًا. لا تُنشئ
                رمزًا طويل الأجل لمجرد تجربة الماسح.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => setResult(null)}
            className="rounded-lg border p-2"
          >
            مسح النتيجة
          </button>
        </div>
      )}
      <p className="text-xs">
        دعوة HRB لبث كاميرا الهاتف تختلف عن رمز مشاركة مسجل Hik-Connect. قراءة
        الرمز لا تعني نجاح التفويض أو وصول الفيديو.
      </p>
    </section>
  );
}
