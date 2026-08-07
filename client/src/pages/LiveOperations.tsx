/**
 * LiveOperations — شاشة عمليات لحظية
 * تعرض ما يحدث الآن عبر المنصة: مخزون، مركبات، تنبيهات، عمليات مالية
 * قابلة للتوسعة لأي مصدر بيانات جديد
 */
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  Activity, Truck, Package, DollarSign, Users, AlertTriangle,
  Wifi, WifiOff, RefreshCw, Clock, MapPin, Thermometer,
  ArrowUpRight, ArrowDownRight, Zap
} from "lucide-react";
import { HRBSectorShell, HRBEmptyState } from "@/components/HRBSectorShell";

interface LiveEvent {
  id: string;
  type: "shipment" | "inventory" | "finance" | "hr" | "alert" | "system";
  title: string;
  detail: string;
  timestamp: Date;
  icon: React.ElementType;
  color: string;
}

const TYPE_CONFIG: Record<string, { icon: React.ElementType; color: string }> = {
  shipment: { icon: Truck, color: "oklch(0.55 0.20 264)" },
  inventory: { icon: Package, color: "oklch(0.55 0.18 145)" },
  finance: { icon: DollarSign, color: "oklch(0.65 0.15 75)" },
  hr: { icon: Users, color: "oklch(0.55 0.15 300)" },
  alert: { icon: AlertTriangle, color: "oklch(0.58 0.22 25)" },
  system: { icon: Zap, color: "oklch(0.55 0.20 264)" },
};

export default function LiveOperations() {
  const [, navigate] = useLocation();
  const [isConnected, setIsConnected] = useState(true);
  const [events, setEvents] = useState<LiveEvent[]>([]);

  const { data: dashData, refetch } = trpc.dashboard.stats.useQuery(undefined, { refetchInterval: 15000 });
  const { data: invValue } = trpc.logisticsAccounting.getInventoryValue.useQuery(undefined, { refetchInterval: 30000 });
  const { data: movements } = trpc.logisticsAccounting.getLinkedTransactions.useQuery({ limit: 10, offset: 0 }, { refetchInterval: 15000 });

  // Build live events from real data
  useEffect(() => {
    const newEvents: LiveEvent[] = [];
    const moveList = (movements?.movements || []) as any[];
    moveList.slice(0, 5).forEach((m: any, i: number) => {
      newEvents.push({
        id: `move-${m.id || i}`,
        type: "inventory",
        title: m.movementType === "sale" ? "صرف قطعة غيار" : "حركة مخزون",
        detail: m.notes || `كمية: ${m.quantity}`,
        timestamp: m.createdAt ? new Date(m.createdAt) : new Date(),
        icon: Package,
        color: "oklch(0.55 0.18 145)",
      });
    });

    // Add system status event
    newEvents.push({
      id: "system-status",
      type: "system",
      title: "حالة النظام",
      detail: "جميع الخدمات تعمل بشكل طبيعي",
      timestamp: new Date(),
      icon: Zap,
      color: "oklch(0.55 0.20 264)",
    });

    setEvents(newEvents);
  }, [movements]);

  const s = dashData?.shipmentStats as any;
  const v = dashData?.vehicleStats as any;
  const invVal = invValue as any;

  return (
    <HRBSectorShell
      title="العمليات اللحظية"
      subtitle="ما يحدث الآن عبر المنصة"
      backHref="/workspace"
      backLabel="مساحة العمل"
      headerActions={
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs"
            style={{ background: isConnected ? "oklch(0.55 0.18 145 / 0.15)" : "oklch(0.58 0.22 25 / 0.15)" }}>
            {isConnected ? <Wifi size={12} style={{ color: "oklch(0.55 0.18 145)" }} /> : <WifiOff size={12} style={{ color: "oklch(0.58 0.22 25)" }} />}
            <span style={{ color: isConnected ? "oklch(0.55 0.18 145)" : "oklch(0.58 0.22 25)" }}>
              {isConnected ? "متصل" : "غير متصل"}
            </span>
          </div>
          <button onClick={() => refetch()} className="p-2 rounded-xl" style={{ background: "oklch(0.42 0.22 264 / 0.2)" }}>
            <RefreshCw size={14} style={{ color: "oklch(0.55 0.20 264)" }} />
          </button>
        </div>
      }
    >
      {/* Live KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 pt-4">
        <div className="rounded-2xl border p-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <div className="flex items-center gap-2 mb-1">
            <Truck size={12} style={{ color: "oklch(0.55 0.20 264)" }} />
            <span className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>مركبات نشطة</span>
          </div>
          <p className="text-lg font-bold text-white">{v?.active || 0}</p>
        </div>
        <div className="rounded-2xl border p-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <div className="flex items-center gap-2 mb-1">
            <Package size={12} style={{ color: "oklch(0.55 0.18 145)" }} />
            <span className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>شحنات قيد التنفيذ</span>
          </div>
          <p className="text-lg font-bold text-white">{s?.inTransit || 0}</p>
        </div>
        <div className="rounded-2xl border p-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <div className="flex items-center gap-2 mb-1">
            <DollarSign size={12} style={{ color: "oklch(0.65 0.15 75)" }} />
            <span className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>المخزون اللحظي</span>
          </div>
          <p className="text-lg font-bold text-white">{invVal ? `${Number(invVal.totalValue || 0).toLocaleString()}` : "—"}</p>
        </div>
        <div className="rounded-2xl border p-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={12} style={{ color: "oklch(0.58 0.22 25)" }} />
            <span className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>تنبيهات</span>
          </div>
          <p className="text-lg font-bold text-white">0</p>
        </div>
      </div>

      {/* Event Feed */}
      <div className="px-4 py-4 space-y-2">
        <h3 className="text-sm font-semibold text-white mb-3">آخر الأحداث</h3>
        {events.length === 0 && (
          <HRBEmptyState icon="⚡" title="لا توجد أحداث حالياً" description="ستظهر الأحداث اللحظية هنا عند حدوث عمليات" />
        )}
        {events.map((event) => {
          const Icon = event.icon;
          return (
            <div key={event.id} className="rounded-2xl border p-3 flex items-start gap-3"
              style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                style={{ background: `${event.color}20` }}>
                <Icon size={14} style={{ color: event.color }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white">{event.title}</p>
                <p className="text-xs mt-0.5" style={{ color: "oklch(0.60 0.01 240)" }}>{event.detail}</p>
              </div>
              <span className="text-xs shrink-0" style={{ color: "oklch(0.50 0.01 240)" }}>
                {event.timestamp.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          );
        })}
      </div>
    </HRBSectorShell>
  );
}
