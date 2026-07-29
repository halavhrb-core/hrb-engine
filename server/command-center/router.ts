import { Router } from "express";
import { promises as fs } from "fs";
import path from "path";

const JOBS_ROOT = process.env.HRB_JOB_ROOT || "/root/HRB_JOB_MANAGER/jobs";
const router = Router();

async function readText(filePath: string): Promise<string | null> {
  try {
    return (await fs.readFile(filePath, "utf8")).trim();
  } catch {
    return null;
  }
}

async function readJob(jobId: string) {
  const dir = path.join(JOBS_ROOT, jobId);
  const [status, createdAt, startedAt, completedAt, exitCode, attempts, pid, command] = await Promise.all([
    readText(path.join(dir, "status")),
    readText(path.join(dir, "created_at")),
    readText(path.join(dir, "started_at")),
    readText(path.join(dir, "completed_at")),
    readText(path.join(dir, "exit_code")),
    readText(path.join(dir, "attempts")),
    readText(path.join(dir, "pid")),
    readText(path.join(dir, "command")),
  ]);

  return {
    id: jobId,
    status: status || "unknown",
    createdAt,
    startedAt,
    completedAt,
    exitCode: exitCode === null ? null : Number(exitCode),
    attempts: attempts === null ? 0 : Number(attempts),
    pid: pid === null ? null : Number(pid),
    command,
  };
}

router.get("/health", (_req, res) => {
  res.json({ ok: true, service: "hrb-command-center", timestamp: new Date().toISOString() });
});

router.get("/jobs", async (_req, res) => {
  try {
    const entries = await fs.readdir(JOBS_ROOT, { withFileTypes: true });
    const jobs = await Promise.all(entries.filter(entry => entry.isDirectory()).map(entry => readJob(entry.name)));
    jobs.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    res.json({ jobs, count: jobs.length, source: JOBS_ROOT });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read jobs";
    res.status(503).json({ jobs: [], count: 0, source: JOBS_ROOT, error: message });
  }
});

router.get("/jobs/:jobId/logs", async (req, res) => {
  const safeId = req.params.jobId.replace(/[^a-zA-Z0-9._-]/g, "");
  if (!safeId || safeId !== req.params.jobId) {
    return res.status(400).json({ error: "Invalid job id" });
  }

  const dir = path.join(JOBS_ROOT, safeId);
  const [stdout, stderr] = await Promise.all([
    readText(path.join(dir, "stdout.log")),
    readText(path.join(dir, "stderr.log")),
  ]);

  return res.json({ id: safeId, stdout: stdout || "", stderr: stderr || "" });
});

export { router as commandCenterRouter };
