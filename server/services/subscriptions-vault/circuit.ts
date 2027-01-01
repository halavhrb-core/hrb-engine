import { REFRESH_CUTOFF_MS, SNAPSHOT_BUDGET_MS } from "../../../shared/subscriptions-vault";

export class CutoffError extends Error {
  readonly cutoffMs: number;
  readonly status = "TIMEOUT_FALLBACK" as const;

  constructor(cutoffMs: number) {
    super("TIMEOUT_FALLBACK");
    this.name = "CutoffError";
    this.cutoffMs = cutoffMs;
  }
}

/** The refresh cap cannot be raised by a caller. */
export function refreshCapMs(requested?: number): number {
  if (requested == null || !Number.isFinite(requested)) return REFRESH_CUTOFF_MS;
  return Math.min(Math.max(1, Math.floor(requested)), REFRESH_CUTOFF_MS);
}

export function snapshotBudgetMs(): number {
  return SNAPSHOT_BUDGET_MS;
}

export function raceCutoff<T>(work: Promise<T>, cutoffMs: number, abort: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort();
      reject(new CutoffError(cutoffMs));
    }, cutoffMs);
    work.then(
      value => {
        if (timedOut) return;
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        if (timedOut) return;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
