import { useState, useEffect } from 'react';

interface ClientShipment {
  id: number;
  status: string;
  origin: string;
  destination: string;
  createdAt: string;
  trackingNumber: string;
}

export default function ClientView() {
  const [shipments, setShipments] = useState<ClientShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [trackingInput, setTrackingInput] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('hrb_token');
    if (token) {
      fetch('/api/trpc/shipments.list', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(r => r.json())
        .then(data => {
          if (data?.result?.data) setShipments(data.result.data.slice(0, 10));
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="bg-primary text-primary-foreground p-4">
        <h1 className="text-lg font-bold">تتبع شحناتي</h1>
        <p className="text-xs text-primary-foreground/70 mt-1">شركة برق غيث لإدارة الأعمال</p>
      </header>

      {/* Tracking Search */}
      <div className="p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={trackingInput}
            onChange={(e) => setTrackingInput(e.target.value)}
            placeholder="أدخل رقم التتبع..."
            className="flex-1 px-4 py-3 rounded-xl border border-border bg-card text-sm"
          />
          <button className="px-4 py-3 bg-primary text-primary-foreground rounded-xl text-sm font-medium">
            تتبع
          </button>
        </div>
      </div>

      {/* Shipments List */}
      <div className="px-4 space-y-3">
        <h2 className="font-semibold text-foreground">شحناتي</h2>
        {loading ? (
          <div className="text-center text-muted-foreground py-8">جاري التحميل...</div>
        ) : shipments.length === 0 ? (
          <div className="text-center text-muted-foreground py-8 bg-muted/30 rounded-xl">
            <p className="text-3xl mb-2">📦</p>
            <p>لا توجد شحنات حالياً</p>
          </div>
        ) : (
          shipments.map(s => (
            <div key={s.id} className="bg-card border border-border rounded-xl p-4">
              <div className="flex justify-between items-start mb-2">
                <span className="text-sm font-medium">{s.trackingNumber || `شحنة #${s.id}`}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  s.status === 'delivered' ? 'bg-green-100 text-green-700' :
                  s.status === 'in_transit' ? 'bg-blue-100 text-blue-700' :
                  s.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-gray-100 text-gray-700'
                }`}>{s.status}</span>
              </div>
              <div className="text-xs text-muted-foreground space-y-1">
                <p>📍 من: {s.origin || 'غير محدد'}</p>
                <p>🏁 إلى: {s.destination || 'غير محدد'}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

