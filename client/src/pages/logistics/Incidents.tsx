import { AlertTriangle } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function Incidents() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><AlertTriangle className="w-6 h-6 text-amber-600" />الحوادث والمخالفات</h1>
      <EmptyState icon="alert" title="لا توجد حوادث مسجلة" description="ستظهر الحوادث والمخالفات هنا عند تسجيلها من السائقين أو المشرفين" action={<button className="mt-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-all active:scale-95">تسجيل حادث</button>} />
    </div>
  );
}
