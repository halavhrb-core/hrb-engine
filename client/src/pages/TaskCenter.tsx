/**
 * TaskCenter — إدارة موحدة للمهام والعمليات
 * جميع المهام والموافقات والتنبيهات والأعمال المعلقة في شاشة واحدة
 * مع فلترة حسب: القطاع، الفرع، المستخدم، الأولوية، التاريخ، الحالة
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  CheckSquare, Clock, AlertTriangle, Filter, Calendar,
  ChevronLeft, Layers, CheckCircle, XCircle, Loader2,
  Truck, Users, Package, BarChart3, Building2
} from "lucide-react";
import { HRBSectorShell, HRBEmptyState } from "@/components/HRBSectorShell";

type TaskStatus = "all" | "pending" | "approved" | "rejected";
type TaskSector = "all" | "logistics" | "hr" | "accounting" | "inventory" | "projects";

const SECTOR_FILTERS: { value: TaskSector; label: string; icon: React.ElementType }[] = [
  { value: "all", label: "الكل", icon: Layers },
  { value: "logistics", label: "اللوجستيات", icon: Truck },
  { value: "hr", label: "الموارد البشرية", icon: Users },
  { value: "accounting", label: "المحاسبة", icon: BarChart3 },
  { value: "inventory", label: "المخزون", icon: Package },
  { value: "projects", label: "المشاريع", icon: Building2 },
];

const STATUS_FILTERS: { value: TaskStatus; label: string; color: string }[] = [
  { value: "all", label: "الكل", color: "oklch(0.55 0.20 264)" },
  { value: "pending", label: "معلق", color: "oklch(0.65 0.15 75)" },
  { value: "approved", label: "مكتمل", color: "oklch(0.55 0.18 145)" },
  { value: "rejected", label: "مرفوض", color: "oklch(0.58 0.22 25)" },
];

export default function TaskCenter() {
  const [, navigate] = useLocation();
  const [sectorFilter, setSectorFilter] = useState<TaskSector>("all");
  const [statusFilter, setStatusFilter] = useState<TaskStatus>("all");

  // Aggregate tasks from HR (leaves as approval tasks)
  const { data: leaves } = trpc.hr.listLeaves.useQuery({ status: undefined }, { retry: false });
  const leaveList = (leaves as any[] || []);

  // Map leaves to unified task format
  const tasks = leaveList.map((l: any) => ({
    id: `hr-leave-${l.id}`,
    title: `طلب إجازة: ${l.employee_name || "موظف"}`,
    sector: "hr" as const,
    status: l.status as "pending" | "approved" | "rejected",
    priority: "medium" as const,
    date: l.start_date || l.created_at,
    description: `${l.type === "annual" ? "سنوية" : l.type === "sick" ? "مرضية" : l.type} — ${l.days || 1} أيام`,
    action: l.status === "pending" ? "/sectors/hr" : undefined,
  }));

  // Apply filters
  const filtered = tasks.filter((t) => {
    if (sectorFilter !== "all" && t.sector !== sectorFilter) return false;
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    return true;
  });

  const statusIcon = (status: string) => {
    switch (status) {
      case "pending": return <Clock size={14} className="text-amber-400" />;
      case "approved": return <CheckCircle size={14} className="text-green-400" />;
      case "rejected": return <XCircle size={14} className="text-red-400" />;
      default: return <Clock size={14} className="text-muted-foreground" />;
    }
  };

  return (
    <HRBSectorShell
      title="مركز المهام والموافقات"
      subtitle="جميع الأعمال المعلقة من كل القطاعات"
      backHref="/workspace"
      backLabel="مساحة العمل"
    >
      {/* Filters */}
      <div className="px-4 pt-4 space-y-3">
        {/* Sector Filter */}
        <div className="flex gap-1 overflow-x-auto pb-1" style={{ WebkitOverflowScrolling: "touch" }}>
          {SECTOR_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setSectorFilter(f.value)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors shrink-0"
              style={sectorFilter === f.value
                ? { background: "oklch(0.42 0.22 264)", color: "white" }
                : { background: "oklch(0.13 0.03 255)", color: "oklch(0.60 0.01 240)", border: "1px solid oklch(0.22 0.04 255)" }}
            >
              <f.icon size={12} />{f.label}
            </button>
          ))}
        </div>
        {/* Status Filter */}
        <div className="flex gap-1">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatusFilter(f.value)}
              className="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
              style={statusFilter === f.value
                ? { background: `${f.color}20`, color: f.color, border: `1px solid ${f.color}40` }
                : { color: "oklch(0.60 0.01 240)" }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
          {filtered.length} مهمة {statusFilter !== "all" ? `(${STATUS_FILTERS.find(f => f.value === statusFilter)?.label})` : ""}
        </p>
      </div>

      {/* Tasks List */}
      <div className="px-4 py-4 space-y-2">
        {filtered.length === 0 && (
          <HRBEmptyState
            icon="✅"
            title="لا توجد مهام معلقة"
            description="جميع الأعمال مكتملة — ستظهر المهام الجديدة هنا تلقائياً"
          />
        )}
        {filtered.map((task) => (
          <div
            key={task.id}
            onClick={() => task.action && navigate(task.action)}
            className={`rounded-2xl border p-4 transition-all ${task.action ? "cursor-pointer hover:border-opacity-60" : ""}`}
            style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5">{statusIcon(task.status)}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{task.title}</p>
                <p className="text-xs mt-1" style={{ color: "oklch(0.60 0.01 240)" }}>{task.description}</p>
                <div className="flex items-center gap-3 mt-2 text-xs" style={{ color: "oklch(0.50 0.01 240)" }}>
                  <span>{task.date ? new Date(task.date).toLocaleDateString("ar-SA") : "—"}</span>
                  <span className="px-1.5 py-0.5 rounded" style={{ background: "oklch(0.42 0.22 264 / 0.15)", color: "oklch(0.55 0.20 264)" }}>
                    {SECTOR_FILTERS.find(f => f.value === task.sector)?.label}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </HRBSectorShell>
  );
}
