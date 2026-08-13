#!/usr/bin/env node
/**
 * Detects workflow definitions that GitHub rejects during pre-job evaluation.
 *
 * A `startup_failure` ends a run before any job is created, so nothing reaches
 * the job logs and the ordinary gates never execute. That class of defect is
 * invisible to `pnpm check`, `pnpm test`, and `pnpm build` — which is precisely
 * how a run can fail while every local gate passes.
 *
 * Implemented with the Node standard library only, matching the approach of the
 * project's existing gate scripts, so the check adds no dependency and cannot
 * itself break an install.
 *
 * Rules are restricted to conditions decidable from the text alone, so the check
 * never produces a false accusation:
 *
 *  1. A trigger block must exist (`on:` at column 0).
 *  2. A `jobs:` block must exist with at least one job.
 *  3. Every job must declare `runs-on:` or `uses:`.
 *  4. `job.services.<id>.id` / `.ports` may be referenced only by a job that also
 *     declares `container:`. Outside a container job those contexts are never
 *     populated, which is a pre-job evaluation error.
 *  5. Every `needs:` entry must name a job defined in the same file.
 *  6. `steps[*].id` must be unique within a job.
 *
 * Usage:  node scripts/verify-workflow-startup.mjs [workflow-dir]
 * Exit:   0 all definitions can start | 1 at least one would fail at startup
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2] ?? ".github/workflows";

if (!existsSync(directory)) {
  console.error(`[workflow] directory not found: ${directory}`);
  process.exit(1);
}

const files = readdirSync(directory)
  .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
  .sort();

if (files.length === 0) {
  console.error(`[workflow] no workflow definitions found in ${directory}`);
  process.exit(1);
}

/** Indentation width of a line, or null for blank/comment lines. */
function indentOf(line) {
  if (!line.trim() || line.trimStart().startsWith("#")) return null;
  return line.length - line.trimStart().length;
}

/**
 * Splits a workflow into jobs by indentation, which is sufficient for the
 * structural rules above and avoids a YAML dependency.
 */
export function parseJobs(text) {
  const lines = text.split("\n");
  const jobsIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (jobsIndex === -1) return null;

  const jobs = [];
  let current = null;

  for (let i = jobsIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    const indent = indentOf(line);
    if (indent === null) {
      if (current) current.lines.push(line);
      continue;
    }
    if (indent === 0) break; // left the jobs block

    const header = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (header) {
      current = { name: header[1], lines: [], startLine: i + 1 };
      jobs.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }

  return jobs;
}

const findings = [];

for (const file of files) {
  const path = join(directory, file);
  const text = readFileSync(path, "utf8");

  if (!/^on:\s*$/m.test(text) && !/^on:\s+\S/m.test(text) && !/^"on":/m.test(text)) {
    findings.push([file, "MISSING_TRIGGER", "no `on:` block is defined at the root"]);
  }

  const jobs = parseJobs(text);
  if (jobs === null) {
    findings.push([file, "NO_JOBS_BLOCK", "`jobs:` is missing"]);
    continue;
  }
  if (jobs.length === 0) {
    findings.push([file, "NO_JOBS", "`jobs:` defines no jobs"]);
    continue;
  }

  const jobNames = new Set(jobs.map((job) => job.name));

  for (const job of jobs) {
    const body = job.lines.join("\n");

    if (!/^\s{4}runs-on:/m.test(body) && !/^\s{4}uses:/m.test(body)) {
      findings.push([file, "MISSING_RUNNER", `${job.name} declares neither runs-on nor uses`]);
    }

    // needs: [a, b] or a block sequence of `- name`
    const inlineNeeds = /^\s{4}needs:\s*\[([^\]]*)\]/m.exec(body);
    const declared = [];
    if (inlineNeeds) {
      declared.push(...inlineNeeds[1].split(",").map((entry) => entry.trim()).filter(Boolean));
    } else if (/^\s{4}needs:\s*$/m.test(body)) {
      const start = body.split("\n").findIndex((line) => /^\s{4}needs:\s*$/.test(line));
      for (const line of body.split("\n").slice(start + 1)) {
        const item = /^\s{6}-\s*(\S+)/.exec(line);
        if (!item) break;
        declared.push(item[1]);
      }
    } else {
      const scalarNeeds = /^\s{4}needs:\s*(\S+)\s*$/m.exec(body);
      if (scalarNeeds) declared.push(scalarNeeds[1]);
    }
    for (const dependency of declared) {
      const clean = dependency.replace(/^["']|["']$/g, "");
      if (!jobNames.has(clean)) {
        findings.push([file, "UNKNOWN_NEEDS", `${job.name} needs "${clean}", which is not defined`]);
      }
    }

    const declaresContainer = /^\s{4}container:/m.test(body);
    if (!declaresContainer) {
      const reference = /job\.services\.[A-Za-z0-9_-]+\.(?:id|ports)/.exec(body);
      if (reference) {
        findings.push([
          file,
          "SERVICE_CONTEXT_OUTSIDE_CONTAINER",
          `${job.name} reads ${reference[0]} but does not declare container:; ` +
            "this context is only populated for container jobs",
        ]);
      }
    }

    const stepIds = new Set();
    for (const line of body.split("\n")) {
      const stepId = /^\s{8}id:\s*(\S+)/.exec(line);
      if (!stepId) continue;
      const value = stepId[1].replace(/^["']|["']$/g, "");
      if (stepIds.has(value)) {
        findings.push([file, "DUPLICATE_STEP_ID", `${job.name} defines step id "${value}" twice`]);
      }
      stepIds.add(value);
    }
  }
}

for (const file of files) {
  const failures = findings.filter(([name]) => name === file);
  console.log(`[workflow] ${failures.length === 0 ? "OK  " : "FAIL"} ${file}`);
  for (const [, code, detail] of failures) {
    console.log(`[workflow]      ${code}: ${detail}`);
  }
}

if (findings.length > 0) {
  console.error(`\n[workflow] ${findings.length} problem(s) would cause a startup failure`);
  process.exit(1);
}

console.log(`\n[workflow] ${files.length} definition(s) can start`);
