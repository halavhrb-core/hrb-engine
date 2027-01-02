/**
 * TaskCenter — إدارة موحدة للمهام والعمليات
 *
 * يجمع الآن مهام الخدمات القائمة مع capability_tasks التي يولدها محرك HRB
 * الديناميكي. لا توجد قائمة مهام موازية: كل حدث آلي يظهر هنا بنفس الفلاتر
 * والمسارات التي يستخدمها المستخدم يومياً.
 */
import { useEffect, useMemo, useState, type ElementType } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Package,
  Users,
  XCircle,
  Truck,
} from "lucide-react";
import { buildEnterpriseNavigation, type NavigationContext } from "../navigation/enterpriseNavigation";
import TaskEssentials from "./TaskEssentials";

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

const STATUS_FILTERS: { value: TaskStatus; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "pending", label: "معلق" },
  { value: "approved", label: "مكتمل" },
  { value: "rejected", label: "ملغى" },
];

const LEAVE_LABELS: Record<string, string> = {
  annual: "سنوية", sick: "مرضية", emergency: "طارئة", unpaid: "بدون راتب",
};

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
  const [params] = useSearchParams();
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const workspace = modulesQuery.data;
  if (!workspace || modulesQuery.isError) {
    return <p role="status" className="p-5">{modulesQuery.isError ? "تعذّر تحميل مساحة العمل." : "جارٍ تحميل مساحة العمل…"}</p>;
  }
  const { access, tenant, enabledModules, activityTemplate } = workspace;
  const context = { enabledModules, activityTemplate, permissions: access.permissions, role: access.role, isPlatformOwner: access.isPlatformOwner };
  const groups = buildEnterpriseNavigation(context);
  const has = (id: string) => groups.some(group => group.items.some(item => item.id === id));
  if (access.isPlatformOwner !== false || !["TENANT_USER", "TENANT_ADMIN"].includes(access.shell) ||
      !tenant.id || tenant.id === "platform" || tenant.status !== "active" || !has("tasks")) {
    return <p role="status" className="p-5">المهام متاحة في مساحة عميل نشطة فقط.</p>;
  }

  // Drop any pending response and local filters on workspace or view changes.
  const essentials = import.meta.env.VITE_HRB_APP_SCOPE === "business" && params.get("view") === "essentials";
  return <TaskView key={tenant.id + ":" + essentials} context={context} tenantName={tenant.name}
    essentials={essentials} canViewLeaves={has("hr")} />;
}

function TaskView({ context, tenantName, essentials, canViewLeaves }: {
  context: NavigationContext;
  tenantName: string;
  essentials: boolean;
  canViewLeaves: boolean;
}) {
  const [sectorFilter, setSectorFilter] = useState<TaskSector>("all");
  const [statusFilter, setStatusFilter] = useState<TaskStatus>("all");
  const [automationTasks, setAutomationTasks] = useState<AutomationTask[]>([]);
  const [automationAvailable, setAutomationAvailable] = useState<boolean | null>(null);

  const enabledModules = context.enabledModules;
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
  const leavesQuery = trpc.hr.listLeaves.useQuery(
    { status: undefined },
    { retry: false, enabled: canViewLeaves },
  );
  const leaveList = canViewLeaves && Array.isArray(leavesQuery.data) ? leavesQuery.data : [];

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tasks/automation?limit=200", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("AUTOMATION_TASKS_UNAVAILABLE");
        return response.json();
      })
      .then((payload) => {
        if (cancelled) return;
        if (!payload?.ok || !Array.isArray(payload.tasks)) throw new Error("INVALID_TASK_RESPONSE");
        setAutomationTasks(payload.tasks);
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
      description: `${LEAVE_LABELS[l.leave_type] ?? "إجازة"} — ${l.days || 1} أيام`,
      action: l.status === "pending" ? "/hr/leaves" : undefined,
      source: "sector",
    }));

    const generatedTasks: UnifiedTask[] = automationTasks.map((task) => ({
      id: `automation-${task.taskId}`,
      title: task.title,
      sector: AUTOMATION_SECTOR[task.event],
      status: automationStatus(task.status),
      priority: automationPriority(task.priority),
      date: task.dueAt,
      description: `المرجع ${task.entityRef}${task.status === "IN_PROGRESS" ? " · قيد التنفيذ" : ""}`,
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

  const loadingTasks = automationAvailable === null || (canViewLeaves && leavesQuery.isLoading);
  const unavailable = automationAvailable === false || (canViewLeaves && leavesQuery.isError);
  if (essentials) {
    const count = filtered.filter(task => task.status === "pending").length;
    const summary = loadingTasks ? "جارٍ جلب المهام…"
      : unavailable ? "تعذّر تحميل بعض المهام"
      : count ? "قيد المتابعة في القائمة · " + count.toLocaleString("ar-SA")
      : "عرض سجل المهام";
    return <TaskEssentials context={context} tenantName={tenantName} taskSummary={summary} />;
  }

  const business = import.meta.env.VITE_HRB_APP_SCOPE === "business";
  const pill = (active: boolean) => "flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium " +
    (active ? "bg-blue-700 text-white" : "bg-card text-card-foreground hover:bg-accent");

  return (
    <section dir="rtl" aria-labelledby="task-inbox" className="min-h-full bg-muted py-4 pb-24 text-foreground">
      <div className="mx-auto max-w-xl space-y-4 px-3">
        <Link className="inline-flex min-h-11 items-center gap-1 font-medium text-blue-700 dark:text-blue-300"
          to={business ? "/tasks?view=essentials" : "/workspace"}>
          <ChevronRight size={18} aria-hidden />{business ? "مهامي" : "مساحة العمل"}
        </Link>
        <h2 id="task-inbox" className="text-2xl font-bold">مركز المهام والموافقات</h2>
        <div role="group" aria-label="القسم" className="flex gap-2 overflow-x-auto py-1">
          {visibleSectorFilters.map(filter => (
            <button key={filter.value} type="button" aria-pressed={sectorFilter === filter.value}
              onClick={() => setSectorFilter(filter.value)} className={pill(sectorFilter === filter.value)}>
              <filter.icon size={16} aria-hidden />{filter.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="حالة المهمة" className="flex flex-wrap gap-1">
          {STATUS_FILTERS.map(filter => (
            <button key={filter.value} type="button" aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)} className={pill(statusFilter === filter.value)}>
              {filter.label}
            </button>
          ))}
        </div>
        <p role="status" className="px-2 text-sm text-muted-foreground">
          {loadingTasks ? "جارٍ جلب المهام…" : unavailable ? "تعذّر تحميل بعض المهام. أعد المحاولة لاحقًا."
            : filtered.length ? "المهام المعروضة · " + filtered.length.toLocaleString("ar-SA")
            : "لا توجد مهام مطابقة. جرّب تغيير القسم أو الحالة."}
        </p>
        <ul className="divide-y divide-border overflow-hidden rounded-3xl bg-card text-card-foreground">
          {filtered.map(task => {
            const Status = task.status === "pending" ? Clock : task.status === "approved" ? CheckCircle : XCircle;
            const content = (
              <>
                <Status size={21} aria-hidden className={task.priority === "critical" ? "shrink-0 text-red-600 dark:text-red-400" : "shrink-0 text-blue-700 dark:text-blue-300"} />
                <span className="min-w-0 flex-1 break-words">
                  <span className="block font-semibold">{task.title}</span>
                  <span className="block text-sm text-muted-foreground">{task.description}</span>
                  <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>{STATUS_FILTERS.find(filter => filter.value === task.status)?.label}</span>
                    <span>{SECTOR_FILTERS.find(filter => filter.value === task.sector)?.label}</span>
                    <span>{task.priority === "critical" ? "حرج" : task.priority === "high" ? "عالٍ" : task.priority === "low" ? "منخفض" : "عادي"}</span>
                    {task.source === "automation" && <span>آلي</span>}
                    {task.date && <span>{new Date(task.date).toLocaleDateString("ar-SA")}</span>}
                  </span>
                </span>
              </>
            );
            return (
              <li key={task.id}>
                {task.action && task.action !== "/tasks" && /^\/[a-zA-Z0-9_-][a-zA-Z0-9_/-]*$/.test(task.action)
                  ? <Link to={task.action} className="flex items-center gap-3 p-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                      {content}<ChevronLeft size={18} aria-hidden className="shrink-0 text-muted-foreground" />
                    </Link>
                  : <div className="flex items-center gap-3 p-4">{content}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
