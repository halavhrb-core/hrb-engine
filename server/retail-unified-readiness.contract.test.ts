import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const panel = readFileSync(new URL("../client/src/pages/retail/RetailUnifiedReadinessPanel.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../client/src/pages/retail/RetailOperationsPage.tsx", import.meta.url), "utf8");
const release = readFileSync(new URL("./_core/release.ts", import.meta.url), "utf8");

describe("single-screen retail sovereign readiness", () => {
  it("is mounted in the canonical retail operations page", () => {
    expect(page).toContain('import RetailUnifiedReadinessPanel from "./RetailUnifiedReadinessPanel"');
    expect(page).toContain("<RetailUnifiedReadinessPanel owner={owner} closureId={closureId} />");
    expect(page).toContain("شاشة السيادة التشغيلية الواحدة");
  });

  it("requires live runtime, canonical SHA and PostgreSQL evidence before showing ready", () => {
    expect(panel).toContain('fetch("/ready"');
    expect(panel).toContain('body?.release?.canonicalAligned === true');
    expect(panel).toContain('item?.name === "database" && item?.state === "ok"');
    expect(panel).toContain("const deploymentReady = !runtime.loading && runtime.ok");
    expect(panel).toContain("closureGates && visualReady && partnerSurfaceReady && deploymentReady");
    expect(panel).toContain('code: "RUNTIME_BLOCKED"');
    expect(panel).toContain('label="النشر والخادم"');
    expect(panel).toContain("تمنع الشاشة كلمة «جاه» تلقائياً");
  });

  it("derives the running release identity from the artifact and canonical remote ref without shell execution", () => {
    expect(release).toContain('const CANONICAL_BRANCH = process.env.HRB_CANONICAL_BRANCH?.trim() || "hrb-phase3-orchestration"');
    expect(release).toContain('const CANONICAL_REPOSITORY = process.env.HRB_REPO_DIR?.trim() || "/opt/hrb-engine"');
    expect(release).toContain("readArtifactCommit");
    expect(release).toContain("refs/remotes/origin/${CANONICAL_BRANCH}");
    expect(release).toContain('path.join(gitDirectory, "packed-refs")');
    expect(release).toContain("canonicalAligned");
    expect(release).not.toMatch(/execSync|spawnSync|child_process/);
  });

  it("fails production readiness closed when either canonical release identity or PostgreSQL is not proven", () => {
    expect(release).toContain('name: "release_identity"');
    expect(release).toContain('item.name === "database" || item.name === "release_identity"');
    expect(release).toContain('res.status(ready ? 200 : 503)');
    expect(release).toContain("running artifact does not match canonical remote head");
    expect(release).toContain("served frontend artifact digest is unproven");
  });
});
