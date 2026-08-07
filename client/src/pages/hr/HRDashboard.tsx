import { Users } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { useLocation } from 'wouter';

export default function HRDashboard() {
  const [, navigate] = useLocation();
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="w-6 h-6 text-blue-600" />الموارد البشرية</h1>
      <EmptyState icon="users" title="لا يوجد موظفون مسجلون" description="أضف بيانات الموظفين لإدارة الحضور والرواتب والإجازات" action={<button onClick={() => navigate("/sectors/hr")} className="mt-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-all active:scale-95">إضافة موظف</button>} />
    </div>
  );
}
