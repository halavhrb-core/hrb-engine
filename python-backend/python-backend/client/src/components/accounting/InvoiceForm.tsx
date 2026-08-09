import { useState } from 'react';

export default function InvoiceForm({ onClose, onSave }: { onClose?: () => void; onSave?: (data: any) => void }) {
  return (
    <div className="p-4 border border-border rounded-xl bg-card">
      <h3 className="font-bold mb-3">إنشاء فاتورة جديدة</h3>
      <p className="text-sm text-muted-foreground">نموذج الفاتورة الإلكترونية — متوافق مع ZATCA</p>
      <div className="flex gap-2 mt-4">
        <button onClick={() => onSave?.({})} className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm">حفظ</button>
        <button onClick={onClose} className="px-4 py-2 bg-muted rounded-lg text-sm">إلغاء</button>
      </div>
    </div>
  );
}
