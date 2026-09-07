import { Navigate } from "react-router-dom";

/**
 * المسار القديم كان يعرض قائمة مهام تشغيلية للقراءة فقط بلا إنشاء أو قرار مباشر.
 * نبقي العنوان القديم متوافقاً مع الروابط المحفوظة، لكن نوحّده مع مركز القيادة
 * الحالي حتى لا توجد واجهتان متنافستان أو شاشة "لا توجد مهام" بلا إجراء.
 */
export default function CommandCenter() {
  return <Navigate to="/command" replace />;
}
