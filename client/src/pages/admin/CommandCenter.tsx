import { useEffect, useMemo, useState } from "react";

interface Job {
  id: string;
  status: string;
  createdAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  exitCode: number | null;
  attempts: number;
  pid: number | null;
  command: string | null;
}

interface JobsResponse {
  jobs: Job[];
  count: number;
  source: string;
  error?: string;
}

const statusLabel: Record<string, string> = {
  queued: "في الانتظار",
  running: "قيد التنفيذ",
  completed: "مكتملة",
  failed: "فاشلة",
  unknown: "غير معروفة",
};

export default function CommandCenter() {
  const [data, setData] = useState<JobsResponse>({ jobs: [], count: 0, source: "" });
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [logs, setLogs] = useState<{ stdout: string; stderr: string } | null>(null);

  async function loadJobs() {
    setLoading(true);
    try {
      const response = await fetch("/api/command-center/jobs", { credentials: "include" });
      const body = (await response.json()) as JobsResponse;
      setData(body);
    } catch (error) {
      setData({ jobs: [], count: 0, source: "", error: error instanceof Error ? error.message : "تعذر تحميل المهام" });
    } finally {
      setLoading(false);
    }
  }

  async function loadLogs(job: Job) {
    setSelectedJob(job);
    setLogs(null);
    const response = await fetch(`/api/command-center/jobs/${encodeURIComponent(job.id)}/logs`, { credentials: "include" });
    setLogs(await response.json());
  }

  useEffect(() => {
    void loadJobs();
    const timer = window.setInterval(() => void loadJobs(), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const counts = useMemo(() => {
    return data.jobs.reduce<Record<string, number>>((acc, job) => {
      acc[job.status] = (acc[job.status] || 0) + 1;
      return acc;
    }, {});
  }, [data.jobs]);

  return (
    <div dir="rtl" className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">مركز قيادة العمليات</h1>
          <p className="text-sm text-muted-foreground">عرض مباشر لمهام HRB الخلفية من المصدر التشغيلي الفعلي.</p>
        </div>
        <button onClick={() => void loadJobs()} className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted" disabled={loading}>
          {loading ? "جارٍ التحديث..." : "تحديث الآن"}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="جميع المهام" value={data.count} />
        <Metric label="قيد التنفيذ" value={counts.running || 0} />
        <Metric label="في الانتظار" value={counts.queued || 0} />
        <Metric label="مكتملة" value={counts.completed || 0} />
        <Metric label="فاشلة" value={counts.failed || 0} />
      </div>

      {data.error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">{data.error}</div>}

      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-right">
              <tr>
                <th className="px-4 py-3">المهمة</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">وقت البدء</th>
                <th className="px-4 py-3">المحاولات</th>
                <th className="px-4 py-3">PID</th>
                <th className="px-4 py-3">رمز الخروج</th>
                <th className="px-4 py-3">السجل</th>
              </tr>
            </thead>
            <tbody>
              {data.jobs.map(job => (
                <tr key={job.id} className="border-t">
                  <td className="max-w-xs px-4 py-3">
                    <div className="font-mono text-xs font-semibold">{job.id}</div>
                    {job.command && <div className="mt-1 truncate text-xs text-muted-foreground" title={job.command}>{job.command}</div>}
                  </td>
                  <td className="px-4 py-3">{statusLabel[job.status] || job.status}</td>
                  <td className="px-4 py-3">{formatDate(job.startedAt || job.createdAt)}</td>
                  <td className="px-4 py-3">{job.attempts}</td>
                  <td className="px-4 py-3">{job.pid ?? "—"}</td>
                  <td className="px-4 py-3">{job.exitCode ?? "—"}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => void loadLogs(job)} className="rounded-md border px-3 py-1.5 hover:bg-muted">عرض</button>
                  </td>
                </tr>
              ))}
              {!loading && data.jobs.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">لا توجد مهام مسجلة في المصدر التشغيلي.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedJob && (
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">سجل المهمة: {selectedJob.id}</h2>
            <button onClick={() => { setSelectedJob(null); setLogs(null); }} className="text-sm text-muted-foreground">إغلاق</button>
          </div>
          {!logs ? <p className="text-sm text-muted-foreground">جارٍ تحميل السجل...</p> : (
            <div className="grid gap-4 lg:grid-cols-2">
              <LogBlock title="المخرجات" value={logs.stdout} />
              <LogBlock title="الأخطاء" value={logs.stderr} />
            </div>
          )}
        </div>
      )}

      {data.source && <p className="text-xs text-muted-foreground">المصدر: {data.source}</p>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border bg-card p-4"><div className="text-sm text-muted-foreground">{label}</div><div className="mt-2 text-2xl font-bold">{value}</div></div>;
}

function LogBlock({ title, value }: { title: string; value: string }) {
  return <div><h3 className="mb-2 text-sm font-medium">{title}</h3><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-left text-xs" dir="ltr">{value || "لا يوجد محتوى"}</pre></div>;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("ar-SA");
}
