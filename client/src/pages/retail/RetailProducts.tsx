import { Tag } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function RetailProducts() {
  return (
    <div className="p-4 md:p-6 space-y-4" dir="rtl">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Tag className="w-6 h-6 text-blue-600" />المنتجات</h1>
      <EmptyState icon="package" title="لا توجد منتجات" description="أضف منتجاتك لبدء البيع عبر نقطة البيع" />
    </div>
  );
}
