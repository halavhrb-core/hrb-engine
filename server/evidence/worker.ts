import { runEvidenceTaskBatch } from "./service";

/** Opt-in until DB migration, admission and actual runtime receipt are verified. */
export function startEvidenceWorker(): () => void {
  if (process.env.HRB_EVIDENCE_WORKER_ENABLED !== "true") return () => {};
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function tick() {
    try { await runEvidenceTaskBatch(); }
    catch { console.error("[HRB evidence worker] unavailable; retry retained"); }
    if (!stopped) { timer = setTimeout(tick, 5000); timer.unref(); }
  }
  void tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}
