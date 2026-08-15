import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Activity, Search, Filter, RefreshCw, Clock, User, Shield, Truck, FileText, Settings } from "lucide-react";

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  auth: <Shield className="w-4 h-4 text-blue-400" />,
  logistics: <Truck className="w-4 h-4 text-green-400" />,
  accounting: <FileText className="w-4 h-4 text-yellow-400" />,
  admin: <Settings className="w-4 h-4 text-purple-400" />,
  user: <User className="w-4 h-4 text-pink-400" />,
};

export default function ActivityLogPage() {
  const [search, setSearch] = useState("");
  const [actorFilter, setActorFilter] = useState("");

  const { data, isLoading, refetch } = trpc.auditLogs.list.useQuery({
    limit: 100,
  });

  const logs = data ?? [];
  const filtered = logs.filter(l =>
    !search ||
    l.action.includes(search) ||
    String(l.actorId ?? "").includes(search) ||
    l.entityType?.includes(search) ||
    String(l.entityId ?? "").includes(search)
  );

  return (
    <div className="p-6 max-w-5xl mx-auto" dir="rtl">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Activity className="w-6 h-6 text-blue-400" />
          <h1 className="text-xl font-bold text-white">سجل النشاط</h1>
          <span className="text-xs bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full">{filtered.length} سجل</span>
        </div>
        <button onClick={() => refetch()} className="flex items-center gap-1 px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600">
          <RefreshCw className="w-4 h-4" /> تحديث
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث في الإجراءات..."
            className="w-full bg-gray-800 border border-gray-700 rounded-lg pr-9 pl-3 py-2 text-sm text-white placeholder-gray-500"
          />
        </div>
        <div className="relative">
          <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={actorFilter}
            onChange={e => setActorFilter(e.target.value)}
            placeholder="فلتر بالمستخدم..."
            className="bg-gray-800 border border-gray-700 rounded-lg pr-9 pl-3 py-2 text-sm text-white placeholder-gray-500 w-48"
          />
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="text-center py-12 text-gray-400">جاري التحميل...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <Activity className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>لا توجد سجلات</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((log) => (
            <div key={log.id} className="bg-gray-800/50 border border-gray-700/50 rounded-xl p-4 flex items-start gap-4">
              <div className="mt-0.5">
                {CATEGORY_ICONS[log.entityType ?? ""] ?? <Activity className="w-4 h-4 text-gray-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-white text-sm">{log.action}</span>
                  {log.entityType && (
                    <span className="text-xs bg-gray-700 text-gray-300 px-2 py-0.5 rounded">{log.entityType}</span>
                  )}
                  {log.entityId && (
                    <span className="text-xs text-gray-500">#{log.entityId}</span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                  {log.actorId && (
                    <span className="flex items-center gap-1"><User className="w-3 h-3" />م.{log.actorId}</span>
                  )}
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(log.createdAt).toLocaleString("ar-SA")}
                  </span>
                  {log.ipAddress && <span className="text-gray-600">{log.ipAddress}</span>}
                </div>
                {log.hashChain && (
                  <div className="mt-1 text-xs font-mono text-gray-600 truncate">{log.hashChain.slice(0, 40)}...</div>
                )}
              </div>
              <div className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${
                "bg-green-500/20 text-green-300"
              }`}>نشاط</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
