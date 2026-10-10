import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const deploy = readFileSync(
  new URL("../scripts/deploy-canonical-safe.sh", import.meta.url),
  "utf8",
);

describe("canonical deploy — object storage runtime readiness", () => {
  it("checks the live platform process environment instead of trusting secret files alone", () => {
    expect(deploy).toContain("S3_RUNTIME_ENV=MISSING");
    expect(deploy).toContain("systemctl show hrb-platform.service -p MainPID");
    expect(deploy).toContain("/proc/$platform_pid/environ");
    for (const name of [
      "HRB_S3_ENDPOINT",
      "HRB_S3_BUCKET",
      "HRB_S3_REGION",
      "HRB_S3_ACCESS_KEY_ID",
      "HRB_S3_SECRET_ACCESS_KEY",
    ]) {
      expect(deploy).toContain(name);
    }
  });

  it("requires the live MinIO health endpoint when S3 is configured", () => {
    expect(deploy).toContain("http://127.0.0.1:9000/minio/health/live");
    expect(deploy).toContain('S3_MINIO_HEALTH_HTTP" = 200');
    expect(deploy).toContain("FAIL=S3_RUNTIME_NOT_READY");
    expect(deploy).toContain("S3_RUNTIME_STATE=READY");
  });

  it("reports the verified runtime state rather than only configuration presence", () => {
    expect(deploy).toContain('echo "S3_RUNTIME_ENV=$S3_RUNTIME_ENV"');
    expect(deploy).toContain('echo "S3_MINIO_HEALTH_HTTP=$S3_MINIO_HEALTH_HTTP"');
    expect(deploy).toContain('"$S3_RUNTIME_STATE" "$PUBLIC_ROOT_CODE"');
  });
});
