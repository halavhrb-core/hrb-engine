import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { FolderOpen, Plus, TrendingUp, CheckCircle, Clock } from "lucide-react";
import {
  SectorPagination,
  SectorPageShell,
  SectorPageState,
} from "@/components/business/SectorPageState";

export default function ProjectsSector() {
  const [tab, setTab] = useState<"projects" | "tasks">("projects");
  const [selectedProject, setSelectedProject] = useState<number | null>(null);
  const [openProject, setOpenProject] = useState(false);
  const [openTask, setOpenTask] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [newProject, setNewProject] = useState({
    name: "",
    code: "",
    contractValue: 0,
    startDate: "",
    endDate: "",
    description: "",
  });
  const [newTask, setNewTask] = useState({
    projectId: 0,
    title: "",
    description: "",
    assignedTo: 0,
    status: "todo",
    priority: "medium",
    dueDate: "",
  });

  const stats = trpc.projects.getStats.useQuery();
  const projects = trpc.projects.list.useQuery({ status: undefined, search });
  const tasks = trpc.projects.listTasks.useQuery(
    { projectId: selectedProject ?? 0 },
    { enabled: !!selectedProject }
  );
  const utils = trpc.useUtils();

  const createProject = trpc.projects.create.useMutation({
    onSuccess: () => {
      utils.projects.list.invalidate();
      utils.projects.getStats.invalidate();
      setOpenProject(false);
      toast.success("تم إنشاء المشروع");
    },
  });
  const updateProgress = trpc.projects.updateProgress.useMutation({
    onSuccess: () => {
      utils.projects.list.invalidate();
      toast.success("تم تحديث التقدم");
    },
  });
  const createTask = trpc.projects.createTask.useMutation({
    onSuccess: () => {
      utils.projects.listTasks.invalidate();
      setOpenTask(false);
      toast.success("تمت إضافة المهمة");
    },
  });

  const s = stats.data as any;
  const loading =
    stats.isLoading ||
    projects.isLoading ||
    (!!selectedProject && tasks.isLoading);
  const error = stats.error || projects.error || tasks.error;
  const projectRows = (projects.data as any[]) || [];
  const pageSize = 8;
  const pagedProjects = projectRows.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  return (
    <SectorPageShell
      title="إدارة المشاريع"
      description="Projects · تتبع المشاريع والعقود والمهام"
    >
      <SectorPageState
        loading={loading}
        error={error}
        onRetry={() => {
          stats.refetch();
          projects.refetch();
          if (selectedProject) tasks.refetch();
        }}
      />
      {!loading && !error && (
        <div>
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="sr-only">إجراءات المشاريع</h2>
            </div>
            <Dialog open={openProject} onOpenChange={setOpenProject}>
              <DialogTrigger asChild>
                <Button className="bg-blue-600 hover:bg-blue-700">
                  <Plus className="w-4 h-4 ml-2" />
                  مشروع جديد
                </Button>
              </DialogTrigger>
              <DialogContent
                className="bg-background border-border text-foreground"
                dir="rtl"
              >
                <DialogHeader>
                  <DialogTitle>إنشاء مشروع</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder="اسم المشروع"
                      value={newProject.name}
                      onChange={e =>
                        setNewProject({ ...newProject, name: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="رمز المشروع"
                      value={newProject.code}
                      onChange={e =>
                        setNewProject({ ...newProject, code: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                  </div>
                  <Input
                    type="number"
                    placeholder="قيمة العقد (ر.س)"
                    value={newProject.contractValue || ""}
                    onChange={e =>
                      setNewProject({
                        ...newProject,
                        contractValue: Number(e.target.value),
                      })
                    }
                    className="bg-background border-input text-foreground"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      placeholder="تاريخ البدء"
                      value={newProject.startDate}
                      onChange={e =>
                        setNewProject({
                          ...newProject,
                          startDate: e.target.value,
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      type="date"
                      placeholder="تاريخ الانتهاء"
                      value={newProject.endDate}
                      onChange={e =>
                        setNewProject({
                          ...newProject,
                          endDate: e.target.value,
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                  </div>
                  <Input
                    placeholder="الوصف"
                    value={newProject.description}
                    onChange={e =>
                      setNewProject({
                        ...newProject,
                        description: e.target.value,
                      })
                    }
                    className="bg-background border-input text-foreground"
                  />
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700"
                    onClick={() => createProject.mutate(newProject)}
                    disabled={!newProject.name}
                  >
                    حفظ
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
            {[
              {
                label: "إجمالي المشاريع",
                value: s?.total ?? 0,
                icon: FolderOpen,
                color: "blue",
              },
              {
                label: "المشاريع النشطة",
                value: s?.active ?? 0,
                icon: Clock,
                color: "green",
              },
              {
                label: "المكتملة",
                value: s?.completed ?? 0,
                icon: CheckCircle,
                color: "purple",
              },
              {
                label: "إجمالي قيمة العقود",
                value: `${Number(s?.total_value ?? 0).toLocaleString()} ر.س`,
                icon: TrendingUp,
                color: "yellow",
              },
              {
                label: "متوسط التقدم",
                value: `${Math.round(Number(s?.avg_progress ?? 0))}%`,
                icon: TrendingUp,
                color: "orange",
              },
            ].map((k, i) => (
              <Card key={i} className="bg-card border-border">
                <CardContent className="p-4">
                  <k.icon className={`w-5 h-5 text-${k.color}-400 mb-2`} />
                  <div className="text-2xl font-bold text-foreground">
                    {k.value}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {k.label}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex gap-2 mb-6">
            {[
              ["projects", "المشاريع"],
              ["tasks", "المهام"],
            ].map(([key, label]) => (
              <Button
                key={key}
                variant={tab === key ? "default" : "outline"}
                onClick={() => setTab(key as any)}
                className={
                  tab === key
                    ? "bg-blue-600"
                    : "border-slate-600 text-muted-foreground hover:bg-slate-700"
                }
              >
                {label}
              </Button>
            ))}
          </div>

          {tab === "projects" && (
            <div>
              <label htmlFor="projects-search" className="sr-only">
                بحث في المشاريع
              </label>
              <Input
                id="projects-search"
                type="search"
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="بحث باسم المشروع…"
                className="mb-4 max-w-sm"
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pagedProjects.map((p: any) => (
                  <Card
                    key={p.id}
                    className="bg-card border-border cursor-pointer hover:border-blue-500 transition-colors"
                    onClick={() => {
                      setSelectedProject(p.id);
                      setTab("tasks");
                    }}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-foreground text-lg">
                          {p.name}
                        </CardTitle>
                        <Badge
                          className={
                            p.status === "active"
                              ? "bg-green-900/50 text-green-300"
                              : p.status === "completed"
                                ? "bg-blue-900/50 text-blue-300"
                                : "bg-yellow-900/50 text-yellow-300"
                          }
                        >
                          {p.status === "active"
                            ? "نشط"
                            : p.status === "completed"
                              ? "مكتمل"
                              : "مخطط"}
                        </Badge>
                      </div>
                      {p.code && (
                        <div className="text-xs text-blue-300 font-mono">
                          {p.code}
                        </div>
                      )}
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">
                            قيمة العقد:
                          </span>
                          <span className="text-yellow-300 font-bold">
                            {Number(p.contract_value).toLocaleString()} ر.س
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>التقدم</span>
                            <span>{p.progress}%</span>
                          </div>
                          <Progress
                            value={Number(p.progress)}
                            className="h-2"
                          />
                        </div>
                        <div className="flex gap-2 pt-1">
                          {[0, 25, 50, 75, 100].map(v => (
                            <Button
                              key={v}
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-xs border-slate-600 text-muted-foreground hover:bg-slate-700"
                              onClick={e => {
                                e.stopPropagation();
                                updateProgress.mutate({
                                  id: p.id,
                                  progress: v,
                                });
                              }}
                            >
                              {v}%
                            </Button>
                          ))}
                        </div>
                        {p.description && (
                          <p className="text-xs text-muted-foreground mt-2">
                            {p.description}
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
                {((projects.data as any[]) || []).length === 0 && (
                  <div className="col-span-2 text-center py-12 text-muted-foreground">
                    لا توجد مشاريع — أنشئ مشروعاً جديداً
                  </div>
                )}
              </div>
              <SectorPagination
                page={page}
                pageSize={pageSize}
                total={projectRows.length}
                onPageChange={setPage}
              />
            </div>
          )}

          {tab === "tasks" && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="text-muted-foreground text-sm">
                  {selectedProject
                    ? `مهام المشروع #${selectedProject}`
                    : "اختر مشروعاً من قائمة المشاريع"}
                </div>
                {selectedProject && (
                  <Dialog open={openTask} onOpenChange={setOpenTask}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        className="bg-blue-600 hover:bg-blue-700"
                      >
                        <Plus className="w-4 h-4 ml-1" />
                        مهمة جديدة
                      </Button>
                    </DialogTrigger>
                    <DialogContent
                      className="bg-background border-border text-foreground"
                      dir="rtl"
                    >
                      <DialogHeader>
                        <DialogTitle>إضافة مهمة</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-3">
                        <Input
                          placeholder="عنوان المهمة"
                          value={newTask.title}
                          onChange={e =>
                            setNewTask({
                              ...newTask,
                              title: e.target.value,
                              projectId: selectedProject,
                            })
                          }
                          className="bg-background border-input text-foreground"
                        />
                        <Input
                          placeholder="الوصف"
                          value={newTask.description}
                          onChange={e =>
                            setNewTask({
                              ...newTask,
                              description: e.target.value,
                            })
                          }
                          className="bg-background border-input text-foreground"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={newTask.priority}
                            onChange={e =>
                              setNewTask({
                                ...newTask,
                                priority: e.target.value,
                              })
                            }
                            className="bg-slate-700 border border-slate-600 text-foreground rounded px-3 py-2 text-sm"
                          >
                            <option value="low">منخفضة</option>
                            <option value="medium">متوسطة</option>
                            <option value="high">عالية</option>
                          </select>
                          <Input
                            type="date"
                            value={newTask.dueDate}
                            onChange={e =>
                              setNewTask({
                                ...newTask,
                                dueDate: e.target.value,
                              })
                            }
                            className="bg-background border-input text-foreground"
                          />
                        </div>
                        <Button
                          className="w-full bg-blue-600 hover:bg-blue-700"
                          onClick={() =>
                            createTask.mutate({
                              ...newTask,
                              projectId: selectedProject,
                            })
                          }
                          disabled={!newTask.title}
                        >
                          حفظ
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
              {selectedProject && (
                <div className="space-y-3">
                  {((tasks.data as any[]) || []).map((t: any) => (
                    <div
                      key={t.id}
                      className="bg-slate-800/50 border border-border rounded-lg p-4 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-foreground font-medium">
                          {t.title}
                        </div>
                        {t.description && (
                          <div className="text-muted-foreground text-sm mt-1">
                            {t.description}
                          </div>
                        )}
                        <div className="flex gap-2 mt-2">
                          <Badge
                            className={
                              t.priority === "high"
                                ? "bg-red-900/50 text-red-300"
                                : t.priority === "medium"
                                  ? "bg-yellow-900/50 text-yellow-300"
                                  : "bg-green-900/50 text-green-300"
                            }
                          >
                            {t.priority === "high"
                              ? "عالية"
                              : t.priority === "medium"
                                ? "متوسطة"
                                : "منخفضة"}
                          </Badge>
                          {t.due_date && (
                            <span className="text-xs text-muted-foreground">
                              {new Date(t.due_date).toLocaleDateString("ar-SA")}
                            </span>
                          )}
                          {t.assignee_name && (
                            <span className="text-xs text-blue-300">
                              {t.assignee_name}
                            </span>
                          )}
                        </div>
                      </div>
                      <Badge
                        className={
                          t.status === "done"
                            ? "bg-green-900/50 text-green-300"
                            : t.status === "in_progress"
                              ? "bg-blue-900/50 text-blue-300"
                              : "bg-slate-700 text-muted-foreground"
                        }
                      >
                        {t.status === "done"
                          ? "مكتمل"
                          : t.status === "in_progress"
                            ? "جارٍ"
                            : "مخطط"}
                      </Badge>
                    </div>
                  ))}
                  {((tasks.data as any[]) || []).length === 0 && (
                    <div className="text-center py-12 text-muted-foreground">
                      لا توجد مهام في هذا المشروع
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </SectorPageShell>
  );
}
