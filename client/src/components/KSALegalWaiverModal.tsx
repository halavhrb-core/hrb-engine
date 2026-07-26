import { useState } from 'react';

export default function KSALegalWaiverModal({ open, onAccept, onClose }: { open: boolean; onAccept: () => void; onClose: () => void }) {
  const [checked, setChecked] = useState(false);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-card rounded-2xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto border border-border">
        <h2 className="text-lg font-bold mb-4">الإقرار القانوني والتعهد التشغيلي</h2>
        <div className="text-sm text-muted-foreground space-y-2 mb-4">
          <p>بالتسجيل في هذه المنصة، يتعهد المستخدم/المنشأة بالالتزام بأنظمة ZATCA وTGA وPDPL.</p>
          <p>المنصة أداة تقنية تسهيلية ولا تمنح شهادات امتثال رسمية.</p>
        </div>
        <label className="flex items-center gap-2 mb-4 cursor-pointer">
          <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} className="w-4 h-4" />
          <span className="text-sm">أقر بالاطلاع والموافقة على الشروط</span>
        </label>
        <div className="flex gap-2">
          <button onClick={onAccept} disabled={!checked} className="flex-1 py-2 bg-primary text-primary-foreground rounded-lg font-medium disabled:opacity-50">اعتماد</button>
          <button onClick={onClose} className="flex-1 py-2 bg-muted text-muted-foreground rounded-lg font-medium">إلغاء</button>
        </div>
      </div>
    </div>
  );
}
