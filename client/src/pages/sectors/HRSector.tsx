import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Users,
  UserPlus,
  Calendar,
  Clock,
  CheckCircle,
  XCircle,
} from "lucide-react";
import {
  SectorPageShell,
  SectorPageState,
} from "@/components/business/SectorPageState";

export default function HRSector() {
  const [tab, setTab] = useState<"employees" | "leaves" | "attendance">(
    "employees"
  );
  const [search, setSearch] = useState("");
  const [openEmp, setOpenEmp] = useState(false);
  const [openLeave, setOpenLeave] = useState(false);
  const [openAtt, setOpenAtt] = useState(false);
  const [newEmp, setNewEmp] = useState({
    employeeNo: "",
    name: "",
    nameEn: "",
    nationalId: "",
    jobTitle: "",
    department: "",
    hireDate: "",
    salary: 0,
    phone: "",
    email: "",
  });
  const [newLeave, setNewLeave] = useState({
    employeeId: 0,
    type: "annual",
    startDate: "",
    endDate: "",
    days: 1,
    reason: "",
  });
  const [newAtt, setNewAtt] = useState({
    employeeId: 0,
    date: new Date().toISOString().slice(0, 10),
    checkIn: "",
    checkOut: "",
    status: "present",
    notes: "",
  });

  const stats = trpc.hr.getStats.useQuery();
  const employees = trpc.hr.listEmployees.useQuery({ search });
  const leaves = trpc.hr.listLeaves.useQuery({ status: undefined });
  const attendance = trpc.hr.listAttendance.useQuery({ date: undefined });
  const utils = trpc.useUtils();

  const createEmp = trpc.hr.createEmployee.useMutation({
    onSuccess: () => {
      utils.hr.listEmployees.invalidate();
      utils.hr.getStats.invalidate();
      setOpenEmp(false);
      toast.success("تمت إضافة الموظف");
    },
  });
  const createLeave = trpc.hr.createLeave.useMutation({
    onSuccess: () => {
      utils.hr.listLeaves.invalidate();
      setOpenLeave(false);
      toast.success("تم تسجيل طلب الإجازة");
    },
  });
  const approveLeave = trpc.hr.approveLeave.useMutation({
    onSuccess: () => {
      utils.hr.listLeaves.invalidate();
      toast.success("تم تحديث الطلب");
    },
  });
  const recordAtt = trpc.hr.recordAttendance.useMutation({
    onSuccess: () => {
      utils.hr.listAttendance.invalidate();
      setOpenAtt(false);
      toast.success("تم تسجيل الحضور");
    },
  });

  const s = stats.data as any;
  const loading =
    stats.isLoading ||
    employees.isLoading ||
    leaves.isLoading ||
    attendance.isLoading;
  const error =
    stats.error || employees.error || leaves.error || attendance.error;

  return (
    <SectorPageShell
      title="الموارد البشرية"
      description="Human Resources · إدارة الموظفين والإجازات والحضور"
    >
      <SectorPageState
        loading={loading}
        error={error}
        onRetry={() => {
          stats.refetch();
          employees.refetch();
          leaves.refetch();
          attendance.refetch();
        }}
      />
      {!loading && !error && (
        <div>
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="sr-only">إجراءات الموارد البشرية</h2>
            </div>
            <div className="flex gap-3">
              <Dialog open={openLeave} onOpenChange={setOpenLeave}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="border-blue-500 text-blue-300 hover:bg-blue-900/30"
                  >
                    <Calendar className="w-4 h-4 ml-2" />
                    طلب إجازة
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="bg-background border-border text-foreground"
                  dir="rtl"
                >
                  <DialogHeader>
                    <DialogTitle>طلب إجازة</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <Select
                      onValueChange={v =>
                        setNewLeave({ ...newLeave, employeeId: Number(v) })
                      }
                    >
                      <SelectTrigger className="bg-background border-input text-foreground">
                        <SelectValue placeholder="اختر الموظف" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {((employees.data as any[]) || []).map((e: any) => (
                          <SelectItem
                            key={e.id}
                            value={String(e.id)}
                            className="text-foreground"
                          >
                            {e.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      onValueChange={v => setNewLeave({ ...newLeave, type: v })}
                    >
                      <SelectTrigger className="bg-background border-input text-foreground">
                        <SelectValue placeholder="نوع الإجازة" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {[
                          ["annual", "سنوية"],
                          ["sick", "مرضية"],
                          ["emergency", "طارئة"],
                          ["unpaid", "بدون راتب"],
                        ].map(([v, l]) => (
                          <SelectItem
                            key={v}
                            value={v}
                            className="text-foreground"
                          >
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="date"
                        value={newLeave.startDate}
                        onChange={e =>
                          setNewLeave({
                            ...newLeave,
                            startDate: e.target.value,
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        type="date"
                        value={newLeave.endDate}
                        onChange={e =>
                          setNewLeave({ ...newLeave, endDate: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <Input
                      type="number"
                      placeholder="عدد الأيام"
                      value={newLeave.days}
                      onChange={e =>
                        setNewLeave({
                          ...newLeave,
                          days: Number(e.target.value),
                        })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="السبب"
                      value={newLeave.reason}
                      onChange={e =>
                        setNewLeave({ ...newLeave, reason: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={() => createLeave.mutate(newLeave)}
                      disabled={!newLeave.employeeId || !newLeave.startDate}
                    >
                      إرسال
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
              <Dialog open={openAtt} onOpenChange={setOpenAtt}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="border-green-500 text-green-300 hover:bg-green-900/30"
                  >
                    <Clock className="w-4 h-4 ml-2" />
                    تسجيل حضور
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="bg-background border-border text-foreground"
                  dir="rtl"
                >
                  <DialogHeader>
                    <DialogTitle>تسجيل حضور</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <Select
                      onValueChange={v =>
                        setNewAtt({ ...newAtt, employeeId: Number(v) })
                      }
                    >
                      <SelectTrigger className="bg-background border-input text-foreground">
                        <SelectValue placeholder="اختر الموظف" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {((employees.data as any[]) || []).map((e: any) => (
                          <SelectItem
                            key={e.id}
                            value={String(e.id)}
                            className="text-foreground"
                          >
                            {e.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="date"
                      value={newAtt.date}
                      onChange={e =>
                        setNewAtt({ ...newAtt, date: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="time"
                        placeholder="وقت الدخول"
                        value={newAtt.checkIn}
                        onChange={e =>
                          setNewAtt({ ...newAtt, checkIn: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        type="time"
                        placeholder="وقت الخروج"
                        value={newAtt.checkOut}
                        onChange={e =>
                          setNewAtt({ ...newAtt, checkOut: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <Select
                      onValueChange={v => setNewAtt({ ...newAtt, status: v })}
                    >
                      <SelectTrigger className="bg-background border-input text-foreground">
                        <SelectValue placeholder="الحالة" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {[
                          ["present", "حاضر"],
                          ["absent", "غائب"],
                          ["late", "متأخر"],
                          ["half_day", "نصف يوم"],
                        ].map(([v, l]) => (
                          <SelectItem
                            key={v}
                            value={v}
                            className="text-foreground"
                          >
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      className="w-full bg-green-600 hover:bg-green-700"
                      onClick={() => recordAtt.mutate(newAtt)}
                      disabled={!newAtt.employeeId}
                    >
                      حفظ
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
              <Dialog open={openEmp} onOpenChange={setOpenEmp}>
                <DialogTrigger asChild>
                  <Button className="bg-blue-600 hover:bg-blue-700">
                    <UserPlus className="w-4 h-4 ml-2" />
                    موظف جديد
                  </Button>
                </DialogTrigger>
                <DialogContent
                  className="bg-background border-border text-foreground"
                  dir="rtl"
                >
                  <DialogHeader>
                    <DialogTitle>إضافة موظف</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="رقم الموظف"
                        value={newEmp.employeeNo}
                        onChange={e =>
                          setNewEmp({ ...newEmp, employeeNo: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        placeholder="رقم الهوية"
                        value={newEmp.nationalId}
                        onChange={e =>
                          setNewEmp({ ...newEmp, nationalId: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <Input
                      placeholder="الاسم بالعربية"
                      value={newEmp.name}
                      onChange={e =>
                        setNewEmp({ ...newEmp, name: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <Input
                      placeholder="الاسم بالإنجليزية"
                      value={newEmp.nameEn}
                      onChange={e =>
                        setNewEmp({ ...newEmp, nameEn: e.target.value })
                      }
                      className="bg-background border-input text-foreground"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="المسمى الوظيفي"
                        value={newEmp.jobTitle}
                        onChange={e =>
                          setNewEmp({ ...newEmp, jobTitle: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        placeholder="القسم"
                        value={newEmp.department}
                        onChange={e =>
                          setNewEmp({ ...newEmp, department: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        placeholder="الراتب (ر.س)"
                        value={newEmp.salary || ""}
                        onChange={e =>
                          setNewEmp({
                            ...newEmp,
                            salary: Number(e.target.value),
                          })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        type="date"
                        placeholder="تاريخ التعيين"
                        value={newEmp.hireDate}
                        onChange={e =>
                          setNewEmp({ ...newEmp, hireDate: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="الجوال"
                        value={newEmp.phone}
                        onChange={e =>
                          setNewEmp({ ...newEmp, phone: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                      <Input
                        placeholder="البريد الإلكتروني"
                        value={newEmp.email}
                        onChange={e =>
                          setNewEmp({ ...newEmp, email: e.target.value })
                        }
                        className="bg-background border-input text-foreground"
                      />
                    </div>
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={() => createEmp.mutate(newEmp)}
                      disabled={!newEmp.employeeNo || !newEmp.name}
                    >
                      حفظ
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
            {[
              {
                label: "إجمالي الموظفين",
                value: s?.total ?? 0,
                icon: Users,
                color: "blue",
              },
              {
                label: "الموظفون النشطون",
                value: s?.active ?? 0,
                icon: CheckCircle,
                color: "green",
              },
              {
                label: "الأقسام",
                value: s?.departments ?? 0,
                icon: Users,
                color: "purple",
              },
              {
                label: "إجمالي الرواتب",
                value: `${Number(s?.total_payroll ?? 0).toLocaleString()} ر.س`,
                icon: Users,
                color: "yellow",
              },
              {
                label: "إجازات معلقة",
                value: s?.pending_leaves ?? 0,
                icon: Calendar,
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

          {/* Tabs */}
          <div className="flex gap-2 mb-6">
            {[
              ["employees", "الموظفون"],
              ["leaves", "الإجازات"],
              ["attendance", "الحضور"],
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

          {tab === "employees" && (
            <div>
              <Input
                placeholder="بحث بالاسم أو رقم الموظف..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="bg-slate-800 border-slate-600 text-foreground max-w-xs mb-4"
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      {[
                        "رقم الموظف",
                        "الاسم",
                        "المسمى",
                        "القسم",
                        "الراتب",
                        "الجوال",
                        "تاريخ التعيين",
                        "الحالة",
                      ].map(h => (
                        <th
                          key={h}
                          className="text-right py-3 px-4 font-medium"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {((employees.data as any[]) || []).map((e: any) => (
                      <tr
                        key={e.id}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <td className="py-3 px-4 font-mono text-blue-300">
                          {e.employee_no}
                        </td>
                        <td className="py-3 px-4 text-foreground font-medium">
                          {e.name}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {e.job_title || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {e.department || "—"}
                        </td>
                        <td className="py-3 px-4 text-yellow-300">
                          {Number(e.salary).toLocaleString()} ر.س
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {e.phone || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-xs">
                          {e.hire_date
                            ? new Date(e.hire_date).toLocaleDateString("ar-SA")
                            : "—"}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            className={
                              e.status === "active"
                                ? "bg-green-900/50 text-green-300"
                                : "bg-red-900/50 text-red-300"
                            }
                          >
                            {e.status === "active" ? "نشط" : "غير نشط"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                    {((employees.data as any[]) || []).length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          className="text-center py-12 text-muted-foreground"
                        >
                          لا يوجد موظفون — أضف موظفاً جديداً
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "leaves" && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    {[
                      "الموظف",
                      "القسم",
                      "النوع",
                      "من",
                      "إلى",
                      "الأيام",
                      "السبب",
                      "الحالة",
                      "إجراء",
                    ].map(h => (
                      <th key={h} className="text-right py-3 px-4 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {((leaves.data as any[]) || []).map((l: any) => (
                    <tr
                      key={l.id}
                      className="border-b border-border hover:bg-muted/50"
                    >
                      <td className="py-3 px-4 text-foreground font-medium">
                        {l.employee_name || "—"}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {l.department || "—"}
                      </td>
                      <td className="py-3 px-4 text-blue-300">{l.type}</td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">
                        {l.start_date
                          ? new Date(l.start_date).toLocaleDateString("ar-SA")
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground text-xs">
                        {l.end_date
                          ? new Date(l.end_date).toLocaleDateString("ar-SA")
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-foreground">{l.days}</td>
                      <td className="py-3 px-4 text-muted-foreground max-w-xs truncate">
                        {l.reason || "—"}
                      </td>
                      <td className="py-3 px-4">
                        {l.status === "pending" ? (
                          <Badge className="bg-yellow-900/50 text-yellow-300">
                            معلق
                          </Badge>
                        ) : l.status === "approved" ? (
                          <Badge className="bg-green-900/50 text-green-300">
                            موافق
                          </Badge>
                        ) : (
                          <Badge className="bg-red-900/50 text-red-300">
                            مرفوض
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {l.status === "pending" && (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              className="bg-green-700 hover:bg-green-600 h-7 px-2"
                              onClick={() =>
                                approveLeave.mutate({
                                  id: l.id,
                                  action: "approve",
                                })
                              }
                            >
                              <CheckCircle className="w-3 h-3" />
                            </Button>
                            <Button
                              size="sm"
                              className="bg-red-700 hover:bg-red-600 h-7 px-2"
                              onClick={() =>
                                approveLeave.mutate({
                                  id: l.id,
                                  action: "reject",
                                })
                              }
                            >
                              <XCircle className="w-3 h-3" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {((leaves.data as any[]) || []).length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center py-12 text-muted-foreground"
                      >
                        لا توجد طلبات إجازة
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "attendance" && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    {[
                      "الموظف",
                      "القسم",
                      "التاريخ",
                      "الدخول",
                      "الخروج",
                      "الحالة",
                      "ملاحظات",
                    ].map(h => (
                      <th key={h} className="text-right py-3 px-4 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {((attendance.data as any[]) || []).map(
                    (a: any, i: number) => (
                      <tr
                        key={i}
                        className="border-b border-border hover:bg-muted/50"
                      >
                        <td className="py-3 px-4 text-foreground font-medium">
                          {a.employee_name || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {a.department || "—"}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground text-xs">
                          {a.date
                            ? new Date(a.date).toLocaleDateString("ar-SA")
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-green-300">
                          {a.check_in || "—"}
                        </td>
                        <td className="py-3 px-4 text-orange-300">
                          {a.check_out || "—"}
                        </td>
                        <td className="py-3 px-4">
                          {a.status === "present" ? (
                            <Badge className="bg-green-900/50 text-green-300">
                              حاضر
                            </Badge>
                          ) : a.status === "absent" ? (
                            <Badge className="bg-red-900/50 text-red-300">
                              غائب
                            </Badge>
                          ) : a.status === "late" ? (
                            <Badge className="bg-yellow-900/50 text-yellow-300">
                              متأخر
                            </Badge>
                          ) : (
                            <Badge className="bg-blue-900/50 text-blue-300">
                              نصف يوم
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {a.notes || "—"}
                        </td>
                      </tr>
                    )
                  )}
                  {((attendance.data as any[]) || []).length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="text-center py-12 text-muted-foreground"
                      >
                        لا توجد سجلات حضور — سجّل حضور اليوم
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </SectorPageShell>
  );
}
