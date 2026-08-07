import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Users, UserPlus, Calendar, Clock, CheckCircle, XCircle } from "lucide-react";
import FileUploader from '@/components/FileUploader';
import {
  HRBSectorShell, HRBLoadingState, HRBErrorState, HRBEmptyState,
  HRBKpiCard, HRBSearchBar
} from "@/components/HRBSectorShell";

const INPUT_CLS = "w-full rounded-xl px-3 py-2 text-sm text-white border outline-none transition-colors";
const INPUT_STYLE = { background: "oklch(0.18 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };
const BTN_PRIMARY = { background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" };
const DLGCLS = { background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };

const LEAVE_TYPES = [["annual","سنوية"],["sick","مرضية"],["emergency","طارئة"],["unpaid","بدون راتب"]];
const ATT_STATUSES = [["present","حاضر"],["absent","غائب"],["late","متأخر"],["half_day","نصف يوم"]];

export default function HRSector() {
  const [tab, setTab] = useState<"employees"|"leaves"|"attendance">("employees");
  const [search, setSearch] = useState("");
  const [openEmp, setOpenEmp] = useState(false);
  const [openLeave, setOpenLeave] = useState(false);
  const [openAtt, setOpenAtt] = useState(false);
  const [newEmp, setNewEmp] = useState({ employeeNo:"", name:"", nameEn:"", nationalId:"", jobTitle:"", department:"", hireDate:"", salary:0, phone:"", email:"" });
  const [newLeave, setNewLeave] = useState({ employeeId:0, type:"annual", startDate:"", endDate:"", days:1, reason:"" });
  const [newAtt, setNewAtt] = useState({ employeeId:0, date:new Date().toISOString().slice(0,10), checkIn:"", checkOut:"", status:"present", notes:"" });

  const stats = trpc.hr.getStats.useQuery();
  const employees = trpc.hr.listEmployees.useQuery({ search });
  const leaves = trpc.hr.listLeaves.useQuery({ status: undefined });
  const attendance = trpc.hr.listAttendance.useQuery({ date: undefined });
  const utils = trpc.useUtils();

  const createEmp = trpc.hr.createEmployee.useMutation({ onSuccess:()=>{ utils.hr.listEmployees.invalidate(); utils.hr.getStats.invalidate(); setOpenEmp(false); toast.success("تمت إضافة الموظف"); }});
  const createLeave = trpc.hr.createLeave.useMutation({ onSuccess:()=>{ utils.hr.listLeaves.invalidate(); setOpenLeave(false); toast.success("تم تسجيل طلب الإجازة"); }});
  const approveLeave = trpc.hr.approveLeave.useMutation({ onSuccess:()=>{ utils.hr.listLeaves.invalidate(); toast.success("تم تحديث الطلب"); }});
  const recordAtt = trpc.hr.recordAttendance.useMutation({ onSuccess:()=>{ utils.hr.listAttendance.invalidate(); setOpenAtt(false); toast.success("تم تسجيل الحضور"); }});

  const s = stats.data as any;
  const empList = (employees.data as any[]||[]);
  const leaveList = (leaves.data as any[]||[]);
  const attList = (attendance.data as any[]||[]);

  const filteredEmp = empList.filter(e => !search || e.name?.includes(search) || e.employee_no?.includes(search) || e.job_title?.includes(search));
  const filteredLeave = leaveList.filter(l => !search || l.employee_name?.includes(search) || l.department?.includes(search));
  const filteredAtt = attList.filter(a => !search || a.employee_name?.includes(search));

  const leaveStatusMap: Record<string,{label:string,color:string,bg:string,border:string}> = {
    pending:  {label:"معلق",   color:"oklch(0.65 0.15 75)", bg:"oklch(0.65 0.15 75 / 0.1)", border:"oklch(0.65 0.15 75 / 0.3)"},
    approved: {label:"موافق",  color:"oklch(0.55 0.18 145)",bg:"oklch(0.55 0.18 145 / 0.1)",border:"oklch(0.55 0.18 145 / 0.3)"},
    rejected: {label:"مرفوض", color:"oklch(0.58 0.22 25)", bg:"oklch(0.58 0.22 25 / 0.1)", border:"oklch(0.58 0.22 25 / 0.3)"},
  };

  return (
    <HRBSectorShell
      title="الموارد البشرية"
      subtitle="إدارة الموظفين والإجازات والحضور"
      headerActions={
        <div className="flex gap-2">
          <Dialog open={openLeave} onOpenChange={setOpenLeave}>
            <DialogTrigger asChild>
              <button className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1"
                style={{borderColor:"oklch(0.42 0.22 264 / 0.4)",color:"oklch(0.55 0.20 264)"}}>
                <Calendar className="w-3.5 h-3.5"/>إجازة
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">طلب إجازة</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Select onValueChange={v=>setNewLeave({...newLeave,employeeId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="اختر الموظف"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{empList.map((e:any)=><SelectItem key={e.id} value={String(e.id)} className="text-white">{e.name}</SelectItem>)}</SelectContent>
                </Select>
                <Select onValueChange={v=>setNewLeave({...newLeave,type:v})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="نوع الإجازة"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{LEAVE_TYPES.map(([v,l])=><SelectItem key={v} value={v} className="text-white">{l}</SelectItem>)}</SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newLeave.startDate} onChange={e=>setNewLeave({...newLeave,startDate:e.target.value})} aria-label="تاريخ البداية"/>
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newLeave.endDate} onChange={e=>setNewLeave({...newLeave,endDate:e.target.value})} aria-label="تاريخ النهاية"/>
                </div>
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="عدد الأيام" value={newLeave.days} onChange={e=>setNewLeave({...newLeave,days:Number(e.target.value)})} min={1}/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="السبب (اختياري)" value={newLeave.reason} onChange={e=>setNewLeave({...newLeave,reason:e.target.value})}/>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newLeave.employeeId||!newLeave.startDate||createLeave.isPending}
                  onClick={()=>createLeave.mutate(newLeave)}>
                  {createLeave.isPending?"جاري الإرسال...":"إرسال الطلب"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={openAtt} onOpenChange={setOpenAtt}>
            <DialogTrigger asChild>
              <button className="px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1"
                style={{borderColor:"oklch(0.55 0.18 145 / 0.4)",color:"oklch(0.55 0.18 145)"}}>
                <Clock className="w-3.5 h-3.5"/>حضور
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">تسجيل حضور</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Select onValueChange={v=>setNewAtt({...newAtt,employeeId:Number(v)})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="اختر الموظف"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{empList.map((e:any)=><SelectItem key={e.id} value={String(e.id)} className="text-white">{e.name}</SelectItem>)}</SelectContent>
                </Select>
                <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newAtt.date} onChange={e=>setNewAtt({...newAtt,date:e.target.value})} aria-label="التاريخ"/>
                <div className="grid grid-cols-2 gap-2">
                  <input type="time" className={INPUT_CLS} style={INPUT_STYLE} placeholder="وقت الدخول" value={newAtt.checkIn} onChange={e=>setNewAtt({...newAtt,checkIn:e.target.value})} aria-label="وقت الدخول"/>
                  <input type="time" className={INPUT_CLS} style={INPUT_STYLE} placeholder="وقت الخروج" value={newAtt.checkOut} onChange={e=>setNewAtt({...newAtt,checkOut:e.target.value})} aria-label="وقت الخروج"/>
                </div>
                <Select onValueChange={v=>setNewAtt({...newAtt,status:v})}>
                  <SelectTrigger style={INPUT_STYLE} className="text-white border-0"><SelectValue placeholder="الحالة"/></SelectTrigger>
                  <SelectContent style={DLGCLS}>{ATT_STATUSES.map(([v,l])=><SelectItem key={v} value={v} className="text-white">{l}</SelectItem>)}</SelectContent>
                </Select>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newAtt.employeeId||recordAtt.isPending}
                  onClick={()=>recordAtt.mutate(newAtt)}>
                  {recordAtt.isPending?"جاري الحفظ...":"حفظ"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={openEmp} onOpenChange={setOpenEmp}>
            <DialogTrigger asChild>
              <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}>
                <UserPlus className="w-4 h-4"/>موظف جديد
              </button>
            </DialogTrigger>
            <DialogContent dir="rtl" style={DLGCLS}>
              <DialogHeader><DialogTitle className="text-white">إضافة موظف</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="رقم الموظف *" value={newEmp.employeeNo} onChange={e=>setNewEmp({...newEmp,employeeNo:e.target.value})} required/>
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="رقم الهوية" value={newEmp.nationalId} onChange={e=>setNewEmp({...newEmp,nationalId:e.target.value})}/>
                </div>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الاسم بالعربية *" value={newEmp.name} onChange={e=>setNewEmp({...newEmp,name:e.target.value})} required/>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الاسم بالإنجليزية" value={newEmp.nameEn} onChange={e=>setNewEmp({...newEmp,nameEn:e.target.value})} dir="ltr"/>
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="المسمى الوظيفي" value={newEmp.jobTitle} onChange={e=>setNewEmp({...newEmp,jobTitle:e.target.value})}/>
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="القسم" value={newEmp.department} onChange={e=>setNewEmp({...newEmp,department:e.target.value})}/>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="الراتب (ر.س)" value={newEmp.salary||""} onChange={e=>setNewEmp({...newEmp,salary:Number(e.target.value)})} min={0}/>
                  <input type="date" className={INPUT_CLS} style={INPUT_STYLE} value={newEmp.hireDate} onChange={e=>setNewEmp({...newEmp,hireDate:e.target.value})} aria-label="تاريخ التعيين"/>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="الجوال" value={newEmp.phone} onChange={e=>setNewEmp({...newEmp,phone:e.target.value})} type="tel"/>
                  <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="البريد الإلكتروني" value={newEmp.email} onChange={e=>setNewEmp({...newEmp,email:e.target.value})} type="email" dir="ltr"/>
                </div>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newEmp.employeeNo||!newEmp.name||createEmp.isPending}
                  onClick={()=>createEmp.mutate(newEmp)}>
                  {createEmp.isPending?"جاري الحفظ...":"حفظ الموظف"}
                </button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      }
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 p-4">
        <HRBKpiCard label="إجمالي الموظفين" value={s?.total??0} />
        <HRBKpiCard label="الموظفون النشطون" value={s?.active??0} accent />
        <HRBKpiCard label="الأقسام" value={s?.departments??0} />
        <HRBKpiCard label="إجمالي الرواتب" value={`${Number(s?.total_payroll??0).toLocaleString()} ر.س`} accent />
        <HRBKpiCard label="إجازات معلقة" value={s?.pending_leaves??0} />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 px-4 pb-2">
        {([["employees","الموظفون",Users],["leaves","الإجازات",Calendar],["attendance","الحضور",Clock]] as [string,string,React.ElementType][]).map(([key,label,Icon])=>(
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
        placeholder={tab==="employees"?"بحث بالاسم أو رقم الموظف...":tab==="leaves"?"بحث في الإجازات...":"بحث في سجل الحضور..."} />

      {/* Employees */}
      {tab==="employees" && (
        <>
          {employees.isLoading && <HRBLoadingState message="جاري تحميل الموظفين..."/>}
          {employees.isError && <HRBErrorState onRetry={()=>utils.hr.listEmployees.invalidate()}/>}
          {!employees.isLoading && !employees.isError && filteredEmp.length===0 && (
            <HRBEmptyState icon="👥" title="لا يوجد موظفون" description="أضف موظفاً جديداً للبدء"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenEmp(true)}>إضافة موظف</button>}/>
          )}
          <div className="overflow-x-auto px-4 pb-4">
            {filteredEmp.length>0 && (
              <table className="w-full text-sm" role="table" aria-label="قائمة الموظفين">
                <thead>
                  <tr className="border-b" style={{borderColor:"oklch(0.22 0.04 255)"}}>
                    {["رقم الموظف","الاسم","المسمى","القسم","الراتب","الجوال","تاريخ التعيين","الحالة"].map(h=>(
                      <th key={h} className="text-right py-3 px-3 font-medium text-xs" style={{color:"oklch(0.55 0.01 240)"}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredEmp.map((e:any)=>(
                    <tr key={e.id} className="border-b transition-colors" style={{borderColor:"oklch(0.16 0.03 255)"}}
                      onMouseEnter={ev=>(ev.currentTarget.style.background="oklch(0.13 0.03 255)")}
                      onMouseLeave={ev=>(ev.currentTarget.style.background="transparent")}>
                      <td className="py-3 px-3 font-mono text-xs" style={{color:"oklch(0.55 0.20 264)"}}>{e.employee_no}</td>
                      <td className="py-3 px-3 font-semibold text-white">{e.name}</td>
                      <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{e.job_title||"—"}</td>
                      <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{e.department||"—"}</td>
                      <td className="py-3 px-3 text-xs font-medium" style={{color:"oklch(0.65 0.15 75)"}}>{Number(e.salary).toLocaleString()} ر.س</td>
                      <td className="py-3 px-3 text-xs" style={{color:"oklch(0.60 0.01 240)"}}>{e.phone||"—"}</td>
                      <td className="py-3 px-3 text-xs" style={{color:"oklch(0.55 0.01 240)"}}>{e.hire_date?new Date(e.hire_date).toLocaleDateString("ar-SA"):"—"}</td>
                      <td className="py-3 px-3">
                        <span className="text-xs px-2 py-0.5 rounded-full border"
                          style={e.status==="active"
                            ?{color:"oklch(0.55 0.18 145)",background:"oklch(0.55 0.18 145 / 0.1)",borderColor:"oklch(0.55 0.18 145 / 0.3)"}
                            :{color:"oklch(0.58 0.22 25)",background:"oklch(0.58 0.22 25 / 0.1)",borderColor:"oklch(0.58 0.22 25 / 0.3)"}}>
                          {e.status==="active"?"نشط":"غير نشط"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* Leaves */}
      {tab==="leaves" && (
        <>
          {leaves.isLoading && <HRBLoadingState message="جاري تحميل الإجازات..."/>}
          {leaves.isError && <HRBErrorState onRetry={()=>utils.hr.listLeaves.invalidate()}/>}
          {!leaves.isLoading && !leaves.isError && filteredLeave.length===0 && (
            <HRBEmptyState icon="📅" title="لا توجد طلبات إجازة" description="لم يتم تسجيل أي طلبات إجازة بعد"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenLeave(true)}>تسجيل إجازة</button>}/>
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredLeave.map((l:any)=>{
              const st = leaveStatusMap[l.status]||leaveStatusMap.pending;
              return (
                <div key={l.id} className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center gap-3"
                  style={{background:"oklch(0.13 0.03 255)",borderColor:"oklch(0.22 0.04 255)"}}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-white text-sm">{l.employee_name||"—"}</p>
                      {l.department && <span className="text-xs" style={{color:"oklch(0.55 0.01 240)"}}>{l.department}</span>}
                    </div>
                    <p className="text-xs mt-1" style={{color:"oklch(0.60 0.01 240)"}}>
                      {l.type} · {l.days} أيام · {l.start_date?new Date(l.start_date).toLocaleDateString("ar-SA"):"—"} — {l.end_date?new Date(l.end_date).toLocaleDateString("ar-SA"):"—"}
                    </p>
                    {l.reason && <p className="text-xs mt-0.5 truncate" style={{color:"oklch(0.55 0.01 240)"}}>{l.reason}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs px-2 py-0.5 rounded-full border" style={{color:st.color,background:st.bg,borderColor:st.border}}>{st.label}</span>
                    {l.status==="pending" && (
                      <>
                        <button className="p-1.5 rounded-lg border" style={{borderColor:"oklch(0.55 0.18 145 / 0.4)",color:"oklch(0.55 0.18 145)"}}
                          onClick={()=>approveLeave.mutate({id:l.id,action:"approve"})} aria-label="موافقة">
                          <CheckCircle className="w-4 h-4"/>
                        </button>
                        <button className="p-1.5 rounded-lg border" style={{borderColor:"oklch(0.58 0.22 25 / 0.4)",color:"oklch(0.58 0.22 25)"}}
                          onClick={()=>approveLeave.mutate({id:l.id,action:"reject"})} aria-label="رفض">
                          <XCircle className="w-4 h-4"/>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Attendance */}
      {tab==="attendance" && (
        <>
          {attendance.isLoading && <HRBLoadingState message="جاري تحميل سجل الحضور..."/>}
          {attendance.isError && <HRBErrorState onRetry={()=>utils.hr.listAttendance.invalidate()}/>}
          {!attendance.isLoading && !attendance.isError && filteredAtt.length===0 && (
            <HRBEmptyState icon="⏰" title="لا توجد سجلات حضور" description="سجّل حضور الموظفين يومياً"
              action={<button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY} onClick={()=>setOpenAtt(true)}>تسجيل حضور</button>}/>
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredAtt.map((a:any)=>(
              <div key={a.id} className="rounded-2xl border p-4 flex items-center gap-3"
                style={{background:"oklch(0.13 0.03 255)",borderColor:"oklch(0.22 0.04 255)"}}>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-white text-sm">{a.employee_name||"—"}</p>
                  <p className="text-xs mt-0.5" style={{color:"oklch(0.60 0.01 240)"}}>
                    {a.date?new Date(a.date).toLocaleDateString("ar-SA"):"—"} · دخول: {a.check_in||"—"} · خروج: {a.check_out||"—"}
                  </p>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full border shrink-0"
                  style={a.status==="present"
                    ?{color:"oklch(0.55 0.18 145)",background:"oklch(0.55 0.18 145 / 0.1)",borderColor:"oklch(0.55 0.18 145 / 0.3)"}
                    :a.status==="absent"
                    ?{color:"oklch(0.58 0.22 25)",background:"oklch(0.58 0.22 25 / 0.1)",borderColor:"oklch(0.58 0.22 25 / 0.3)"}
                    :{color:"oklch(0.65 0.15 75)",background:"oklch(0.65 0.15 75 / 0.1)",borderColor:"oklch(0.65 0.15 75 / 0.3)"}}>
                  {a.status==="present"?"حاضر":a.status==="absent"?"غائب":a.status==="late"?"متأخر":"نصف يوم"}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </HRBSectorShell>
  );
}
