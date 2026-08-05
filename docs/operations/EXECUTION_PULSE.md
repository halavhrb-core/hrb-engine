# HRB Execution Pulse

`HRB Execution Pulse` is the owner-facing evidence gate for every update on
`hrb-phase3-orchestration`.

## What appears after every push

- executor and command summary;
- commit SHA and changed files;
- task status and blocker;
- per-task and overall completion percentage;
- a downloadable JSON report and an Arabic GitHub Actions summary.

The percentage is derived from completed versus remaining ledger steps. A task
may set an explicit `progress_percent` when its acceptance gates are measurable.
No executor may mark a service complete without evidence links and successful
tests recorded in `docs/operations/TASK_LEDGER.json`.

## Executor contract

Codex, Claude, Manus, n8n, HRB705, and human operators must update the same task
record before reporting success. They must set `assigned_executor`, `connector`,
`status`, `heartbeat_at`, completed and remaining steps, blockers, result, and
evidence links. Parallel private status is not accepted.

For an external/manual result, run the workflow from GitHub Actions and provide
the executor and a short result. The report is then generated from the canonical
ledger without changing or deploying production.

## Owner view

Open **GitHub → Actions → HRB Execution Pulse → latest run → Summary**. The same
run contains a 90-day artifact named `hrb-execution-pulse-<run number>` with
`latest.md` and `latest.json`.
