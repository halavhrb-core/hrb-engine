import { useState } from 'react';

export default function BarcodeScanner({ onScan, label, placeholder }: { onScan?: (code: string) => void; label?: string; placeholder?: string }) {
  const [scanning, setScanning] = useState(false);

  const simulateScan = () => {
    setScanning(true);
    setTimeout(() => {
      const code = 'HRB-' + Math.random().toString(36).substring(2, 10).toUpperCase();
      onScan?.(code);
      setScanning(false);
    }, 1500);
  };

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-6 text-center">
      <div className="text-4xl mb-3">📷</div>
      <p className="text-sm text-muted-foreground mb-3">ماسح الباركود</p>
      <button
        onClick={simulateScan}
        disabled={scanning}
        className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50"
      >
        {scanning ? 'جاري المسح...' : 'بدء المسح'}
      </button>
    </div>
  );
}
