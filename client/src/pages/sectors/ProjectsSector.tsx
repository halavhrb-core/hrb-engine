import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { FolderOpen, ListTodo, Plus, CheckCircle } from "lucide-react";
import {
  HRBSectorShell, HRBLoadingState, HRBErrorState, HRBEmptyState,
  HRBKpiCard, HRBSearchBar
} from "@/components/HRBSectorShell";

const INPUT_CLS = "w-full rounded-xl px-3 py-2 text-sm text-white border outline-none transition-colors";
const INPUT_STYLE = { background: "oklch(0.18 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };
const BTN_PRIMARY = { background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" };
const DLGCLS = { background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };

const PROJECT_STATUSES = [["planning","تخطيط"],["active","نشط"],["on_hold","متوقف"],["completed","مكتمل"],["cancelled","ملغى"]];
const TASK_PRIORITIES = [["low","منخفضة"],["medium","متوسطة"],["high","عالية"],["critical","حرجة"]];

const statusStyle: Record<string,{color:string,bg:string,border:string}> = {
  planning:  {color:"oklch(0.55 0.20 264)",bg:"oklch(0.55 0.20 264 / 0.1)",border:"oklch(0.55 0.20 264 / 0.3)"},
  active:    {color:"oklch(0.55 0.18 145)",bg:"oklch(0.55 0.18 145 / 0.1)",border:"oklch(0.55 0.18 145 / 0.3)"},
  on_hold:   {color:"oklch(0.65 0.15 75)", bg:"oklch(0.65 0.15 75 / 0.1)", border:"oklch(0.65 0.15 75 / 0.3)"},
  completed: {color:"oklch(0.65 0.15 75)", bg:"oklch(0.65 0.15 75 / 0.1)", border:"oklch(0.65 0.15 75 / 0.3)"},
  cancelled: {color:"oklch(0.58 0.22 25)", bg:"oklch(0.58 0.22 25 / 0.1)", border:"oklch(0.58 0.22 25 / 0.3)"},
};
const statusLabel: Record<string,string> = {
  planning:"تخطيط", active:"نشط", on_hold:"متوقف", completed:"مكتمل", cancelled:"ملغى"
};
const priorityStyle: Record<string,{color:string}> = {
  low:      {color:"oklch(0.55 0.01 240)"},
  medium:   {color:"oklch(0.65 0.15 75)"},
  high:     {color:"oklch(0.58 0.22 25)"},
  critical: {color:"oklch(0.55 0.22 15)"},
};

export default function ProjectsSector() {
  const [tab, setTab] = useState<"projects"|"tasks">("projects");
  const [search, setSearch] = useState("");
  const [selectedProject, setSelectedProject] = useState<number|null>(null);
  const [openProject, setOpenProject] = useState(false);
  const [openTask, setOpenTask] = useState(false);
  const [newProject, setNewProject] = useState({ projectNo:"", name:"", nameEn:"", client:"", status:"planning", startDate:"", endDate:"", budget:0, description:"" });
  const [newTask, setNewTask] = useState({ projectId:0, title:"", description:"", priority:"medium", dueDate:"" });

  const stats = trpc.projects.getStats.useQuery();
  const projects = trpc.projects.list.useQuery({ search });
  const tasks = trpc.projects.listTasks.useQuery({ projectId: selectedProject ?? 0 }, { enabled: selectedProject !== null });
  const utils = trpc.useUtils();

  const createProject = trpc.projects.create.useMutation({ onSuccess:()=>{ utils.projects.list.invalidate(); utils.projects.getStats.invalidate(); setOpenProject(false); toast.success("تم إنشاء المشروع"); }});
  const createTask = trpc.projects.createTask.useMutation({ onSuccess:()=>{ utils.projects.listTasks.invalidate(); setOpenTask(false); toast.success("تمت إضافة المهمة"); }});
  const updateTaskStatus = trpc.projects.updateProgress.useMutation({ onSuccess:()=>{ utils.projects.listTasks.invalidate(); utils.projects.getStats.invalidate(); toast.success("تم تحديث المهمة"); }});

  const s = stats.data as any;
  const projectList = (projects.data as any[]||[]);
  const taskList = (tasks.data as any[]||[]);

  const filteredProjects = projectList.filter(p => !search || p.name?.includes(search) || p.client?.includes(search) || p.project_no?.includes(search));
  const filteredTasks = taskList.filter(t => !search || t.title?.includes(search) || t.assigned_to?.includes(search));

  return (
    <HRBSectorShell
      title="المشاريع والمقاولات"
      subtitle="إدارة المشاريع والمهام والميزانيات"
      headerActions={
        <div className="flex gap-2">
          <Dialog open={openTask} onOpenChange={setOpenTask}>
            <DialogTrigger asChild>
              <button className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1"
                style={{borderColor:"oklch(0.42 0.22 264 / 0.4)",color:"oklch(0.55 0.20 264)"}}>
                <ListTodo className="w-3.5 h-3.5"/>مهمة
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">إضافة مهمة</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Select onValueChange={v=>setNewTask({...newTask,projectId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="اختر المشروع *"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{projectList.map((p:any)=><SelectItem key={p.id} value={String(p.id)} className="text-white">{p.name}</SelectItem>)}</SelectContent>
                </Select>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="عنوان المهمة *" value={newTask.title} onChange={e=>setNewTask({...newTask,title:e.target.value})} required/>
                <textarea className={INPUT_CLS} style={INPUT_STYLE} placeholder="الوصف (اختياري)" value={newTask.description} onChange={e=>setNewTask({...newTask,description:e.target.value})} rows={2}/>
                <div className="grid grid-cols-2 gap-2">
                  <Select onValueChange={v=>setNewTask({...newTask,priority:v})}>
                    <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="الأولوية"/></SelectTrigger>
                    <SelectContent style={DLGCLS}>{TASK_PRIORITIES.map(([v,l])=><SelectItem key={v} value={v} className="text-white">{l}</SelectItem>)}</SelectContent>
                  </Select>
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newTask.dueDate} onChange={e=>setNewTask({...newTask,dueDate:e.target.value})} aria-label="تاريخ الاستحقاق"/>
                </div>
                {/* ربط المسؤول بالموظفين يتطلب تكامل HR — مؤجل */}
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newTask.projectId||!newTask.title||createTask.isPending}
                  onClick={()=>createTask.mutate({ projectId: newTask.projectId, title: newTask.title, description: newTask.description||undefined, priority: newTask.priority, dueDate: newTask.dueDate||undefined })}>
                  {createTask.isPending?"جاري الإضافة...":"إضافة المهمة"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={openProject} onOpenChange={setOpenProject}>
            <DialogTrigger asChild>
              <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}>
                <Plus className="w-4 h-4"/>مشروع جديد
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">مشروع جديد</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="رقم المشروع *" value={newProject.projectNo} onChange={e=>setNewProject({...newProject,projectNo:e.target.value})} required/>
                  <Select onValueChange={v=>setNewProject({...newProject,status:v})}>
                    <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="الحالة"/></SelectTrigger>
                    <SelectContent style={DLGCLS}>{PROJECT_STATUSES.map(([v,l])=><SelectItem key={v} value={v} className="text-white">{l}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="اسم المشروع *" value={newProject.name} onChange={e=>setNewProject({...newProject,name:e.target.value})} required/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="Project Name (English)" value={newProject.nameEn} onChange={e=>setNewProject({...newProject,nameEn:e.target.value})} dir="ltr"/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="العميل" value={newProject.client} onChange={e=>setNewProject({...newProject,client:e.target.value})}/>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newProject.startDate} onChange={e=>setNewProject({...newProject,startDate:e.target.value})} aria-label="تاريخ البداية"/>
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newProject.endDate} onChange={e=>setNewProject({...newProject,endDate:e.target.value})} aria-label="تاريخ الانتهاء"/>
                </div>
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="الميزانية (ر.س)" value={newProject.budget||""} onChange={e=>setNewProject({...newProject,budget:Number(e.target.value)})} min={0}/>
                <textarea className={INPUT_CLS} style={INPUT_STYLE} placeholder="وصف المشروع (اختياري)" value={newProject.description} onChange={e=>setNewProject({...newProject,description:e.target.value})} rows={2}/>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newProject.projectNo||!newProject.name||createProject.isPending}
                  onClick={()=>createProject.mutate(newProject)}>
                  {createProject.isPending?"جاري الإنشاء...":"إنشاء المشروع"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      }
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4">
        <HRBKpiCard label="إجمالي المشاريع" value={s?.total??0} />
        <HRBKpiCard label="المشاريع النشطة" value={s?.active??0} accent />
        <HRBKpiCard label="المهام المعلقة" value={s?.pending_tasks??0} />
        <HRBKpiCard label="إجمالي الميزانية" value={`${Number(s?.total_budget??0).toLocaleString()} ر.س`} accent />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 px-4 pb-2">
        {([["projects","المشاريع",FolderOpen],["tasks","المهام",ListTodo]] as [string,string,React.ElementType][]).map(([key,label,Icon])=>(
          <button key={key as string} onClick={()=>setTab(key as any)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
            style={tab===key
              ?{background:"oklch(0.42 0.22 264)",color:"white"}
              :{background:"oklch(0.13 0.03 255)",color:"oklch(0.60 0.01 240)",border:"1px solid oklch(0.22 0.04 255)"}}>
            <Icon className="w-4 h-4"/>{label as string}
          </button>
        ))}
      </div>

      <HRBSearchBar value={search} onChange={setSearch}
        placeholder={tab==="projects"?"بحث بالاسم أو العميل...":"بحث في المهام..."} />

      {/* Projects */}
      {tab==="projects" && (
        <>
          {projects.isLoading && <HRBLoadingState message="جاري تحميل المشاريع..."/>}
          {projects.isError && <HRBErrorState onRetry={()=>utils.projects.list.invalidate()}/>}
          {!projects.isLoading && !projects.isError && filteredProjects.length===0 && (
            <HRBEmptyState icon="📁" title="لا توجد مشاريع" description="أنشئ مشروعاً جديداً للبدء"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenProject(true)}>مشروع جديد</button>}/>
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredProjects.map((p:any)=>{
              const st = statusStyle[p.status]||statusStyle.planning;
              const progress = p.total_tasks > 0 ? Math.round((p.completed_tasks/p.total_tasks)*100) : 0;
              return (
                <div key={p.id} className="rounded-2xl border p-4 cursor-pointer transition-colors"
                  style={{background:"oklch(0.13 0.03 255)",borderColor:selectedProject===p.id?"oklch(0.42 0.22 264)":"oklch(0.22 0.04 255)"}}
                  onClick={()=>{ setSelectedProject(p.id===selectedProject?null:p.id); setTab("tasks"); }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-white text-sm">{p.name}</p>
                        <span className="text-xs font-mono" style={{color:"oklch(0.55 0.20 264)"}}>{p.project_no}</span>
                      </div>
                      {p.client && <p className="text-xs mt-0.5" style={{color:"oklch(0.60 0.01 240)"}}>العميل: {p.client}</p>}
                      <p className="text-xs mt-0.5" style={{color:"oklch(0.55 0.01 240)"}}>
                        {p.start_date?new Date(p.start_date).toLocaleDateString("ar-SA"):"—"} — {p.end_date?new Date(p.end_date).toLocaleDateString("ar-SA"):"—"}
                        {p.budget > 0 && ` · ${Number(p.budget).toLocaleString()} ر.س`}
                      </p>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full border shrink-0"
                      style={{color:st.color,background:st.bg,borderColor:st.border}}>
                      {statusLabel[p.status]||p.status}
                    </span>
                  </div>
                  {p.total_tasks > 0 && (
                    <div className="mt-3">
                      <div className="flex justify-between text-xs mb-1" style={{color:"oklch(0.55 0.01 240)"}}>
                        <span>التقدم</span><span>{progress}% ({p.completed_tasks}/{p.total_tasks})</span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{background:"oklch(0.22 0.04 255)"}}>
                        <div className="h-full rounded-full transition-all" style={{width:`${progress}%`,background:"linear-gradient(90deg, oklch(0.42 0.22 264), oklch(0.65 0.15 75))"}}/>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Tasks */}
      {tab==="tasks" && (
        <>
          {selectedProject && (
            <div className="mx-4 mb-2 px-3 py-2 rounded-xl flex items-center justify-between"
              style={{background:"oklch(0.42 0.22 264 / 0.1)",border:"1px solid oklch(0.42 0.22 264 / 0.3)"}}>
              <p className="text-xs" style={{color:"oklch(0.55 0.20 264)"}}>
                عرض مهام: {projectList.find(p=>p.id===selectedProject)?.name||"—"}
              </p>
              <button className="text-xs" style={{color:"oklch(0.58 0.22 25)"}} onClick={()=>setSelectedProject(null)}>عرض الكل</button>
            </div>
          )}
          {tasks.isLoading && <HRBLoadingState message="جاري تحميل المهام..."/>}
          {tasks.isError && <HRBErrorState onRetry={()=>utils.projects.listTasks.invalidate()}/>}
          {!tasks.isLoading && !tasks.isError && filteredTasks.length===0 && (
            <HRBEmptyState icon="✅" title="لا توجد مهام" description="أضف مهمة جديدة للمشروع"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenTask(true)}>إضافة مهمة</button>}/>
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredTasks.map((t:any)=>{
              const pr = priorityStyle[t.priority]||{color:"oklch(0.60 0.01 240)"};
              const isOverdue = t.due_date && new Date(t.due_date) < new Date() && t.status !== "done";
              return (
                <div key={t.id} className="rounded-2xl border p-4 flex items-center gap-3"
                  style={{background:"oklch(0.13 0.03 255)",borderColor:isOverdue?"oklch(0.58 0.22 25 / 0.4)":"oklch(0.22 0.04 255)"}}>
                  <button className="shrink-0 p-1 rounded-lg transition-colors"
                    style={{color:t.status==="done"?"oklch(0.55 0.18 145)":"oklch(0.40 0.01 240)"}}
                    onClick={()=>updateTaskStatus.mutate({id:t.id,progress:t.status==="done"?0:100})}
                    aria-label={t.status==="done"?"إلغاء الإتمام":"تحديد كمكتملة"}>
                    <CheckCircle className="w-5 h-5"/>
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className={`font-semibold text-sm ${t.status==="done"?"line-through":""}`}
                      style={{color:t.status==="done"?"oklch(0.50 0.01 240)":"white"}}>{t.title}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {t.project_name && <span className="text-xs" style={{color:"oklch(0.55 0.20 264)"}}>{t.project_name}</span>}
                      {t.assigned_to && <span className="text-xs" style={{color:"oklch(0.60 0.01 240)"}}>· {t.assigned_to}</span>}
                      {t.due_date && <span className="text-xs" style={{color:isOverdue?"oklch(0.58 0.22 25)":"oklch(0.55 0.01 240)"}}>· {new Date(t.due_date).toLocaleDateString("ar-SA")}</span>}
                    </div>
                  </div>
                  <span className="text-xs shrink-0" style={{color:pr.color}}>
                    {t.priority==="low"?"↓":t.priority==="medium"?"→":t.priority==="high"?"↑":"⚡"}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </HRBSectorShell>
  );
}
