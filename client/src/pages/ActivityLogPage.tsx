import { useState, useMemo } from "react";
import { LogIn, FileText, Package, Users, Settings, Trash2, Edit, Plus, Filter, Calendar, User } from "lucide-react";

interface ActivityEntry {
  id: number;
  user: string;
  userInitial: string;
  userColor: string;
  action: string;
  target: string;
  time: string;
  date: string;
  type: "login" | "create" | "edit" | "delete" | "settings";
}

const mockActivities: ActivityEntry[] = [
  { id: 1, user: "حسين علي", userInitial: "ح", userColor: "bg-pink-500", action: "سجل الدخول للنظام", target: "", time: "15:33:01", date: "اليوم", type: "login" },
  { id: 2, user: "حسين علي", userInitial: "ح", userColor: "bg-pink-500", action: "أضاف فاتورة جديدة", target: "#INV-0042", time: "14:22:15", date: "اليوم", type: "create" },
  { id: 3, user: "حسين علي", userInitial: "ح", userColor: "bg-pink-500", action: "عدّل بيانات عميل", target: "شركة برق غيث", time: "13:10:44", date: "اليوم", type: "edit" },
  { id: 4, user: "أحمد محمد", userInitial: "أ", userColor: "bg-blue-500", action: "أضاف منتجاً جديداً", target: "إطار 17 بوصة", time: "11:05:30", date: "اليوم", type: "create" },
  { id: 5, user: "أحمد محمد", userInitial: "أ", userColor: "bg-blue-500", action: "حذف سجل مخزون", target: "مستودع السلي", time: "10:44:12", date: "اليوم", type: "delete" },
  { id: 6, user: "سارة العمري", userInitial: "س", userColor: "bg-purple-500", action: "سجل الدخول للنظام", target: "", time: "09:15:00", date: "اليوم", type: "login" },
  { id: 7, user: "حسين علي", userInitial: "ح", userColor: "bg-pink-500", action: "عدّل إعدادات الضرائب", target: "ضريبة القيمة المضافة", time: "17:30:00", date: "أمس", type: "settings" },
  { id: 8, user: "أحمد محمد", userInitial: "أ", userColor: "bg-blue-500", action: "أضاف موظفاً جديداً", target: "خالد الغامدي", time: "16:00:00", date: "أمس", type: "create" },
  { id: 9, user: "سارة العمري", userInitial: "س", userColor: "bg-purple-500", action: "أصدرت تقرير المبيعات", target: "يوليو 2026", time: "14:20:00", date: "أمس", type: "create" },
];

const typeConfig = {
  login: { icon: LogIn, color: "text-blue-600", bg: "bg-blue-100", label: "دخول" },
  create: { icon: Plus, color: "text-green-600", bg: "bg-green-100", label: "إضافة" },
  edit: { icon: Edit, color: "text-amber-600", bg: "bg-amber-100", label: "تعديل" },
  delete: { icon: Trash2, color: "text-red-600", bg: "bg-red-100", label: "حذف" },
  settings: { icon: Settings, color: "text-purple-600", bg: "bg-purple-100", label: "إعدادات" },
};

const users = ["الكل", "حسين علي", "أحمد محمد", "سارة العمري"];
const dates = ["الكل", "اليوم", "أمس"];
const types = ["الكل", "دخول", "إضافة", "تعديل", "حذف", "إعدادات"];

export default function ActivityLogPage() {
  const [filterUser, setFilterUser] = useState("الكل");
  const [filterDate, setFilterDate] = useState("الكل");
  const [filterType, setFilterType] = useState("الكل");
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    return mockActivities.filter(a => {
      const typeLabel = typeConfig[a.type].label;
      return (
        (filterUser === "الكل" || a.user === filterUser) &&
        (filterDate === "الكل" || a.date === filterDate) &&
        (filterType === "الكل" || typeLabel === filterType)
      );
    });
  }, [filterUser, filterDate, filterType]);

  const grouped = useMemo(() => {
    const groups: Record<string, ActivityEntry[]> = {};
    filtered.forEach(a => {
      if (!groups[a.date]) groups[a.date] = [];
      groups[a.date].push(a);
    });
    return groups;
  }, [filtered]);

  return (
    <div className="p-4 max-w-2xl mx-auto" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">سجل النشاطات</h1>
          <p className="text-sm text-gray-500">{filtered.length} نشاط</p>
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
            showFilters ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <Filter size={15} />
          فلترة
        </button>
      </div>

      {/* Filter bar */}
      {showFilters && (
        <div className="bg-blue-50 rounded-2xl p-4 mb-4 space-y-3 border border-blue-100">
          <div>
            <p className="text-xs font-medium text-blue-800 mb-1.5 flex items-center gap-1"><User size={12} /> المستخدم</p>
            <div className="flex gap-2 flex-wrap">
              {users.map(u => (
                <button key={u} onClick={() => setFilterUser(u)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterUser === u ? "bg-blue-600 text-white" : "bg-white text-gray-600 border border-gray-200"}`}>
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-blue-800 mb-1.5 flex items-center gap-1"><Calendar size={12} /> التاريخ</p>
            <div className="flex gap-2 flex-wrap">
              {dates.map(d => (
                <button key={d} onClick={() => setFilterDate(d)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterDate === d ? "bg-blue-600 text-white" : "bg-white text-gray-600 border border-gray-200"}`}>
                  {d}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-blue-800 mb-1.5 flex items-center gap-1"><Filter size={12} /> النوع</p>
            <div className="flex gap-2 flex-wrap">
              {types.map(t => (
                <button key={t} onClick={() => setFilterType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${filterType === t ? "bg-blue-600 text-white" : "bg-white text-gray-600 border border-gray-200"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Activity groups */}
      {Object.entries(grouped).map(([date, entries]) => (
        <div key={date} className="mb-5">
          {/* Date badge — مطابق لـ daftra */}
          <div className="flex justify-end mb-3">
            <span className="bg-blue-600 text-white text-sm px-4 py-1.5 rounded-xl font-medium shadow-sm">{date}</span>
          </div>
          <div className="space-y-2">
            {entries.map(entry => {
              const cfg = typeConfig[entry.type];
              const Icon = cfg.icon;
              return (
                <div key={entry.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex items-start gap-3 shadow-sm hover:shadow-md transition-shadow">
                  {/* Type icon */}
                  <div className={`w-9 h-9 rounded-xl ${cfg.bg} flex items-center justify-center shrink-0 mt-0.5`}>
                    <Icon size={16} className={cfg.color} />
                  </div>
                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 text-sm leading-snug">
                      {entry.user} <span className="text-gray-500 font-normal">({entry.action})</span>
                      {entry.target && <span className="text-blue-600 font-medium"> {entry.target}</span>}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color} font-medium`}>{cfg.label}</span>
                      <span className="text-xs text-gray-400 flex items-center gap-1">🕐 {entry.time}</span>
                    </div>
                  </div>
                  {/* User avatar */}
                  <div className={`w-8 h-8 rounded-full ${entry.userColor} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
                    {entry.userInitial}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {filtered.length === 0 && (
        <div className="text-center py-12 text-gray-400">
          <Filter size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">لا توجد نشاطات تطابق الفلتر</p>
        </div>
      )}
    </div>
  );
}
