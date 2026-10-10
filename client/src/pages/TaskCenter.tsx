/**
 * TaskCenter — إدارة موحدة للمهام والعمليات
 *
 * يجمع الآن مهام الخدمات القائمة مع capability_tasks التي يولدها محرك HRB
 * الديناميكي. لا توجد قائمة مهام موازية: كل حدث آلي يظهر هنا بنفس الفلاتر
 * والمسارات التي يستخدمها المستخدم يومياً.
 */
import { useEffect, useMemo, useState, type ElementType } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle,
  Clock,
  Layers,
  Package,
  Users,
  XCircle,
  Truck,
} from "lucide-react";
import { HRBSectorShell, HRBEmptyState } from "@/components/HRBSectorShell";

type TaskStatus = "all" | "pending" | "approved" | "rejected";
type TaskSector = "all" | "logistics" | "hr" | "accounting" | "inventory" | "projects" | "crm" | "operations";
type UnifiedTask = {
  id: string;
  title: string;
  sector: Exclude<TaskSector, "all">;
  status: Exclude<TaskStatus, "all">;
  priority: "low" | "medium" | "high" | "critical";
  date?: string | number | Date | null;
  description: string;
  action?: string;
  source: "sector" | "automation";
};

type AutomationTask = {
  taskId: string;
  event: "LOW_STOCK" | "DOCUMENT_EXPIRING" | "INVOICE_MISMATCH" | "CUSTOMER_ONBOARDING" | "SLA_BREACH" | "QR_SCANNED";
  entityRef: string;
  title: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "CRITICAL";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  actionTarget: string;
  dueAt: string;
  assignedTo?: number | null;
  createdAt: string;
  updatedAt: string;
};

const SECTOR_FILTERS: { value: TaskSector; label: string; icon: ElementType }[] = [
  { value: "all", label: "الكل", icon: Layers },
  { value: "logistics", label: "النقل والتوصيل", icon: Truck },
  { value: "hr", label: "الموارد البشرية", icon: Users },
  { value: "accounting", label: "المحاسبة", icon: BarChart3 },
  { value: "inventory", label: "المخزون", icon: Package },
  { value: "projects", label: "المشاريع", icon: Building2 },
  { value: "crm", label: "العملاء", icon: Users },
  { value: "operations", label: "الأتمتة", icon: Activity },
];

const STATUS_FILTERS: { value: TaskStatus; label: string; color: string }[] = [
  { value: "all", label: "الكل", color: "oklch(0.55 0.20 264)" },
  { value: "pending", label: "معلق", color: "oklch(0.65 0.15 75)" },
  { value: "approved", label: "مكتمل", color: "oklch(0.55 0.18 145)" },
  { value: "rejected", label: "ملغى", color: "oklch(0.58 0.22 25)" },
];

const AUTOMATION_SECTOR: Record<AutomationTask["event"], Exclude<TaskSector, "all">> = {
  LOW_STOCK: "inventory",
  DOCUMENT_EXPIRING: "operations",
  INVOICE_MISMATCH: "accounting",
  CUSTOMER_ONBOARDING: "crm",
  SLA_BREACH: "operations",
  QR_SCANNED: "operations",
};

function automationStatus(status: AutomationTask["status"]): Exclude<TaskStatus, "all"> {
  if (status === "COMPLETED") return "approved";
  if (status === "CANCELLED") return "rejected";
  return "pending";
}

function automationPriority(priority: AutomationTask["priority"]): UnifiedTask["priority"] {
  if (priority === "CRITICAL") return "critical";
  if (priority === "HIGH") return "high";
  if (priority === "LOW") return "low";
  return "medium";
}

export default function TaskCenter() {
  const navigate = useNavigate();
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const [sectorFilter, setSectorFilter] = useState<TaskSector>("all");
  const [statusFilter, setStatusFilter] = useState<TaskStatus>("all");
  const [automationTasks, setAutomationTasks] = useState<AutomationTask[]>([]);
  const [automationAvailable, setAutomationAvailable] = useState(true);

  const enabledModules = modulesQuery.data?.enabledModules ?? [];
  const visibleSectorFilters = useMemo(() => {
    const enabled = new Set(enabledModules);
    return SECTOR_FILTERS.filter((filter) => {
      if (filter.value === "all" || filter.value === "operations") return true;
      if (filter.value === "logistics") return enabled.has("logistics");
      if (filter.value === "hr") return enabled.has("hr");
      if (filter.value === "accounting") return enabled.has("accounting");
      if (filter.value === "inventory") return enabled.has("inventory");
      if (filter.value === "projects") return enabled.has("construction");
      if (filter.value === "crm") return enabled.has("crm");
      return false;
    });
  }, [enabledModules]);
  const visibleTaskSectors = useMemo(
    () => new Set(visibleSectorFilters.filter((item) => item.value !== "all").map((item) => item.value)),
    [visibleSectorFilters],
  );

  useEffect(() => {
    if (!visibleSectorFilters.some((filter) => filter.value === sectorFilter)) {
      setSectorFilter("all");
    }
  }, [sectorFilter, visibleSectorFilters]);

  // Existing HR approval work remains part of the same center only when HR is enabled.
  const { data: leaves } = trpc.hr.listLeaves.useQuery(
    { status: undefined },
    { retry: false, enabled: enabledModules.includes("hr") },
  );
  const leaveList = (leaves as any[] || []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tasks/automation?limit=200", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("AUTOMATION_TASKS_UNAVAILABLE");
        return response.json();
      })
      .then((payload) => {
        if (cancelled) return;
        setAutomationTasks(Array.isArray(payload?.tasks) ? payload.tasks : []);
        setAutomationAvailable(true);
      })
      .catch(() => {
        if (cancelled) return;
        setAutomationTasks([]);
        setAutomationAvailable(false);
      });
    return () => { cancelled = true; };
  }, []);

  const tasks = useMemo<UnifiedTask[]>(() => {
    const hrTasks: UnifiedTask[] = leaveList.map((l: any) => ({
      id: `hr-leave-${l.id}`,
      title: `طلب إجازة: ${l.employee_name || "موظف"}`,
      sector: "hr",
      status: (l.status === "approved" ? "approved" : l.status === "rejected" ? "rejected" : "pending"),
      priority: "medium",
      date: l.start_date || l.created_at,
      description: `${l.type === "annual" ? "سنوية" : l.type === "sick" ? "مرضية" : l.type} — ${l.days || 1} أيام`,
      action: l.status === "pending" ? "/sectors/hr" : undefined,
      source: "sector",
    }));

    const generatedTasks: UnifiedTask[] = automationTasks.map((task) => ({
      id: `automation-${task.taskId}`,
      title: task.title,
      sector: AUTOMATION_SECTOR[task.event],
      status: automationStatus(task.status),
      priority: automationPriority(task.priority),
      date: task.dueAt,
      description: `${task.event} · ${task.entityRef}${task.status === "IN_PROGRESS" ? " · قيد التنفيذ" : ""}`,
      action: task.status === "PENDING" || task.status === "IN_PROGRESS" ? task.actionTarget : undefined,
      source: "automation",
    }));

    return [...generatedTasks, ...hrTasks];
  }, [automationTasks, leaveList]);

  const filtered = tasks.filter((task) => {
    if (!visibleTaskSectors.has(task.sector)) return false;
    if (sectorFilter !== "all" && task.sector !== sectorFilter) return false;
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    return true;
  });

  const statusIcon = (status: UnifiedTask["status"]) => {
    switch (status) {
      case "pending": return <Clock size={14} className="text-amber-400" />;
      case "approved": return <CheckCircle size={14} className="text-green-400" />;
      case "rejected": return <XCircle size={14} className="text-red-400" />;
    }
  };

  return (
    <HRBSectorShell
      title="مركز المهام والموافقات"
      subtitle="الأعمال المعلقة للخدمات المفعلة في مؤسستك ومحرك الأتمتة"
      backHref="/workspace"
      backLabel="مساحة العمل"
    >
      <div className="px-4 pt-4 space-y-3">
        <div className="flex gap-1 overflow-x-auto pb-1" style={{ WebkitOverflowScrolling: "touch" }}>
          {visibleSectorFilters.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setSectorFilter(filter.value)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors shrink-0"
              style={sectorFilter === filter.value
                ? { background: "oklch(0.42 0.22 264)", color: "white" }
                : { background: "oklch(0.13 0.03 255)", color: "oklch(0.60 0.01 240)", border: "1px solid oklch(0.22 0.04 255)" }}
            >
              <filter.icon size={12} />{filter.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setStatusFilter(filter.value)}
              className="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
              style={statusFilter === filter.value
                ? { background: `${filter.color}20`, color: filter.color, border: `1px solid ${filter.color}40` }
                : { color: "oklch(0.60 0.01 240)" }}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>
          <span>{filtered.length} مهمة {statusFilter !== "all" ? `(${STATUS_FILTERS.find(f => f.value === statusFilter)?.label})` : ""}</span>
          <span className={automationAvailable ? "text-emerald-400" : "text-amber-400"}>
            {automationAvailable ? "الأتمتة متصلة" : "الأتمتة غير متاحة حالياً"}
          </span>
        </div>
      </div>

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
            style={{ background: "oklch(0.13 0.03 255)", borderColor: task.priority === "critical" ? "oklch(0.55 0.22 25)" : "oklch(0.22 0.04 255)" }}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5">{statusIcon(task.status)}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-white truncate">{task.title}</p>
                  {task.source === "automation" && (
                    <span className="rounded-full border border-blue-400/20 bg-blue-400/10 px-1.5 py-0.5 text-[10px] text-blue-300">آلي</span>
                  )}
                </div>
                <p className="text-xs mt-1" style={{ color: "oklch(0.60 0.01 240)" }}>{task.description}</p>
                <div className="flex items-center gap-3 mt-2 text-xs" style={{ color: "oklch(0.50 0.01 240)" }}>
                  <span>{task.date ? new Date(task.date).toLocaleDateString("ar-SA") : "—"}</span>
                  <span className="px-1.5 py-0.5 rounded" style={{ background: "oklch(0.42 0.22 264 / 0.15)", color: "oklch(0.55 0.20 264)" }}>
                    {SECTOR_FILTERS.find(f => f.value === task.sector)?.label}
                  </span>
                  <span>{task.priority === "critical" ? "حرج" : task.priority === "high" ? "عالٍ" : task.priority === "low" ? "منخفض" : "عادي"}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </HRBSectorShell>
  );
}
