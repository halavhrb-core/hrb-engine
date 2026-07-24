import { FileText } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function TransportRequests() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="w-6 h-6 text-teal-600" />طلبات النقل</h1>
      <EmptyState icon="document" title="لا توجد طلبات نقل" description="ستظهر طلبات النقل هنا عند استقبالها من العملاء عبر البوابة أو API" />
    </div>
  );
}

