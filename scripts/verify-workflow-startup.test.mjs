import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const VALIDATOR = new URL("./verify-workflow-startup.mjs", import.meta.url).pathname;

function runOn(definition) {
  const directory = mkdtempSync(join(tmpdir(), "wf-"));
  try {
    writeFileSync(join(directory, "candidate.yml"), definition, "utf8");
    const result = spawnSync(process.execPath, [VALIDATOR, directory], { encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const HEALTHY = `name: Healthy
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - name: Build
        id: build
        run: echo build
  publish:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - run: echo publish
`;

test("accepts a definition that can start", () => {
  const { status } = runOn(HEALTHY);
  assert.equal(status, 0);
});

test("rejects a service-context reference outside a container job", () => {
  // This is the exact shape that produced startup_failure on run 31495431781.
  const definition = `name: Broken
on:
  push:
    branches: [main]
jobs:
  recovery:
    runs-on: ubuntu-24.04
    services:
      postgres:
        image: postgres:16
    steps:
      - name: Use the service container
        env:
          CONTAINER_ID: \${{ job.services.postgres.id }}
        run: echo "$CONTAINER_ID"
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /SERVICE_CONTEXT_OUTSIDE_CONTAINER/);
});

test("permits the same reference when the job declares a container", () => {
  const definition = `name: Container job
on:
  push:
    branches: [main]
jobs:
  recovery:
    runs-on: ubuntu-24.04
    container: node:22
    services:
      postgres:
        image: postgres:16
    steps:
      - name: Use the service container
        env:
          CONTAINER_ID: \${{ job.services.postgres.id }}
        run: echo "$CONTAINER_ID"
`;
  const { status } = runOn(definition);
  assert.equal(status, 0);
});

test("rejects a job with no runner", () => {
  const definition = `name: No runner
on:
  push:
    branches: [main]
jobs:
  orphan:
    steps:
      - run: echo hello
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /MISSING_RUNNER/);
});

test("rejects a dependency on a job that does not exist", () => {
  const definition = `name: Bad needs
on:
  push:
    branches: [main]
jobs:
  publish:
    needs: [compile]
    runs-on: ubuntu-24.04
    steps:
      - run: echo publish
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /UNKNOWN_NEEDS/);
});

test("rejects a duplicated step id", () => {
  const definition = `name: Duplicate ids
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - name: First
        id: shared
        run: echo one
      - name: Second
        id: shared
        run: echo two
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /DUPLICATE_STEP_ID/);
});

test("rejects a definition with no trigger", () => {
  const definition = `name: No trigger
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - run: echo hello
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /MISSING_TRIGGER/);
});

test("rejects a definition with no jobs block", () => {
  const definition = `name: No jobs
on:
  push:
    branches: [main]
`;
  const { status, output } = runOn(definition);
  assert.equal(status, 1);
  assert.match(output, /NO_JOBS_BLOCK/);
});

test("accepts the repository's own workflow definitions", () => {
  const result = spawnSync(process.execPath, [VALIDATOR, ".github/workflows"], { encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});

test("the TypeScript contract tests run under a compatible Node version", () => {
  const workflow = readFileSync(new URL("../.github/workflows/hrb-canonical-ci.yml", import.meta.url), "utf8");
  const job = workflow.match(/^  workflow-definitions:\s*\n([\s\S]*?)(?=^  \S|(?![\s\S]))/m)?.[1];
  assert.ok(job, "Missing workflow-definitions job");
  assert.match(job, /node --experimental-strip-types --test scripts\/verify-smart-capture-multipart-storage-key\.test\.mjs/);
  assert.match(job, /node-version:\s*["']?24["']?\s*$/m, "Use Node 24 for native TypeScript contract tests");
});
