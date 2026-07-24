import { useState } from 'react';
import { Camera } from 'lucide-react';

export default function BarcodeScanner({ onScan, label }: { onScan?: (code: string) => void; label?: string; placeholder?: string }) {
  const [manualCode, setManualCode] = useState('');

  const handleManualSubmit = () => {
    if (manualCode.trim()) {
      onScan?.(manualCode.trim());
      setManualCode('');
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-6 text-center" dir="rtl">
      <Camera className="w-8 h-8 mx-auto mb-3 text-gray-400" />
      <p className="text-sm text-gray-500 mb-3">{label || 'ماسح الباركود'}</p>
      <p className="text-xs text-gray-400 mb-3">سيتم تفعيل المسح عند ربط كاميرا الجهاز</p>
      <div className="flex gap-2">
        <input
          value={manualCode}
          onChange={e => setManualCode(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleManualSubmit()}
          placeholder="أدخل الرمز يدوياً"
          className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <button
          onClick={handleManualSubmit}
          disabled={!manualCode.trim()}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50 hover:bg-blue-700 transition-colors"
        >
          إدخال
        </button>
      </div>
    </div>
  );
}
