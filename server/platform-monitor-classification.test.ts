import { describe, expect, it } from "vitest";
import {
  hasActionableBlocker,
  isBlockedTaskStatus,
  type LedgerTask,
} from "./routers/platformMonitor";

function task(status: string, blockers: string[] = []): LedgerTask {
  return {
    task_id: `task-${status}`,
    objective: "test",
    status,
    blockers,
  };
}

describe("platform monitor task classification", () => {
  it("counts only explicit blocked states as blocked", () => {
    expect(isBlockedTaskStatus("BLOCKED")).toBe(true);
    expect(isBlockedTaskStatus("BLOCKED_CONNECTOR")).toBe(true);
    expect(isBlockedTaskStatus("BLOCKED_EXTERNAL_INPUT")).toBe(true);
    expect(isBlockedTaskStatus("COMPLETED")).toBe(false);
    expect(isBlockedTaskStatus("VERIFYING")).toBe(false);
  });

  it("does not turn historical notes on completed work into blocked tasks", () => {
    expect(
      hasActionableBlocker(task("COMPLETED", ["historical limitation"])),
    ).toBe(false);
    expect(
      hasActionableBlocker(
        task("COMPLETED_PUSHED", ["production was outside the old task"]),
      ),
    ).toBe(false);
  });

  it("keeps blockers on active work in the attention bucket", () => {
    expect(
      hasActionableBlocker(task("VERIFYING", ["runtime receipt missing"])),
    ).toBe(true);
    expect(
      hasActionableBlocker(task("IN_PROGRESS", ["external input required"])),
    ).toBe(true);
    expect(
      hasActionableBlocker(task("BLOCKED", ["connector unavailable"])),
    ).toBe(false);
  });
});
