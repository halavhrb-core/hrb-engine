/**
 * BND-42: eBPF Syscall Monitor
 * API: /api/admin/security-advanced (حقيقي)
 */
import { useState, useEffect } from "react";
import { Activity, RefreshCw, Shield } from "lucide-react";

interface eBPFData {
  status: string;
  monitoredSyscalls: string[];
  recentEvents: Array<{
    ts: string;
    syscall: string;
    pid: number;
    result: string;
  }>;
  note: string;
}

export default function EBPFPage() {
  const [data, setData] = useState<eBPFData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/security-advanced", {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const result = await res.json();
      setData(result.ebpf);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const i = setInterval(fetchData, 10000);
    return () => clearInterval(i);
  }, []);

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Activity className="w-6 h-6 text-cyan-400" /> مراقبة eBPF
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            BND-42 — مراقبة نداءات النظام (Syscalls)
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-1 px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
        >
          <RefreshCw className="w-4 h-4" /> تحديث
        </button>
      </div>

      {loading && (
        <div className="text-center text-gray-400 py-8">جاري التحميل...</div>
      )}
      {error && (
        <div className="bg-red-900/30 border border-red-700 rounded-lg p-4 text-red-300 text-sm">
          خطأ: {error}
        </div>
      )}

      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-gray-800 rounded-xl p-4 border border-cyan-700">
              <div className="text-cyan-400 text-sm">حالة المراقبة</div>
              <div className="text-2xl font-bold text-cyan-300 mt-1">
                {data.status}
              </div>
            </div>
            <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
              <div className="text-gray-400 text-sm">Syscalls المراقبة</div>
              <div className="text-2xl font-bold text-white mt-1">
                {data.monitoredSyscalls.length}
              </div>
            </div>
          </div>

          <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
            <h3 className="text-white font-semibold mb-3">Syscalls المراقبة</h3>
            <div className="flex flex-wrap gap-2">
              {data.monitoredSyscalls.map((s) => (
                <span
                  key={s}
                  className="px-3 py-1 bg-cyan-900/40 text-cyan-300 rounded-full text-xs font-mono"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
            <div className="px-4 py-3 bg-gray-900 text-gray-400 text-sm font-medium">
              الأحداث الأخيرة
            </div>
            <table className="w-full text-sm">
              <thead className="bg-gray-900/50">
                <tr>
                  {["الوقت", "Syscall", "PID", "النتيجة"].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-2 text-right text-gray-400 text-xs"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {data.recentEvents.map((e, i) => (
                  <tr key={i} className="hover:bg-gray-750">
                    <td className="px-4 py-2 text-gray-400 text-xs font-mono">
                      {new Date(e.ts).toLocaleTimeString("ar-SA")}
                    </td>
                    <td className="px-4 py-2 text-cyan-300 font-mono text-xs">
                      {e.syscall}
                    </td>
                    <td className="px-4 py-2 text-gray-300 font-mono text-xs">
                      {e.pid}
                    </td>
                    <td className="px-4 py-2">
                      <span className="px-2 py-0.5 bg-green-900/40 text-green-300 rounded text-xs">
                        {e.result}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-yellow-900/20 border border-yellow-700 rounded-lg p-3 flex items-start gap-2">
            <Shield className="w-4 h-4 text-yellow-400 mt-0.5 flex-shrink-0" />
            <p className="text-yellow-300 text-xs">{data.note}</p>
          </div>
        </>
      )}
      <div className="text-xs text-gray-600 border-t border-gray-800 pt-2">
        ADR-042 | مصدر البيانات: /api/admin/security-advanced (حقيقي) |
        ITEM_42_STATUS=REAL
      </div>
    </div>
  );
}
