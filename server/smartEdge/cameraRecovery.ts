#!/usr/bin/env node
/**
 * HRB Camera Recovery — local-only NVR/video barcode recovery.
 *
 * Raw video never leaves the customer's device. The program samples a bounded
 * historical export with ffmpeg, decodes visible barcodes with zbarimg, deletes
 * the temporary frames, and writes metadata-only RETAIL_CAMERA_OBSERVATION
 * records for the signed HRB Smart Edge export-folder channel.
 *
 * This is evidence recovery, not a promise that arbitrary CCTV can identify
 * every product. HRB's server-side reconciliation requires dual-camera counts,
 * money evidence and a high confidence threshold before automatic adjustment.
 */
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type CameraRole = "FRONT" | "BAGGING" | "EXIT";
type ObservationType = "ITEM_SEEN" | "ITEM_BAGGED" | "ITEM_EXIT";

type VideoInput = {
  path: string;
  captureStartedAt: string;
};

type RecoveryConfig = {
  recoveryId: string;
  closureId: string;
  siteId: string;
  cameraRole: CameraRole;
  fromAt: string;
  toAt: string;
  sampleFps?: number;
  minimumGapFrames?: number;
  outputDirectory: string;
  inputs: VideoInput[];
};

type Observation = {
  id: string;
  recoveryId: string;
  closureId: string;
  siteId: string;
  cameraRole: CameraRole;
  observationType: ObservationType;
  skuRef: string;
  quantity: number;
  confidence: number;
  occurredAt: string;
  evidenceHash: string;
  sourceEventRefHash: string;
};

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function iso(value: unknown, field: string) {
  if (typeof value !== "string") throw new Error(`CONFIG_${field}_REQUIRED`);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error(`CONFIG_${field}_INVALID`);
  return date;
}

function requireString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`CONFIG_${field}_REQUIRED`);
  return value.trim();
}

async function commandAvailable(command: string) {
  try {
    await execFileAsync(command, ["--version"], { timeout: 10_000, maxBuffer: 1024 * 1024 });
    return true;
  } catch (error: any) {
    return error?.code !== "ENOENT";
  }
}

async function loadConfig(configPath: string): Promise<RecoveryConfig> {
  const raw = JSON.parse(await fs.readFile(configPath, "utf8")) as Record<string, unknown>;
  const recoveryId = requireString(raw.recoveryId, "recoveryId");
  const closureId = requireString(raw.closureId, "closureId");
  const siteId = requireString(raw.siteId, "siteId");
  if (![recoveryId, closureId, siteId].every(isUuid)) throw new Error("CONFIG_UUID_INVALID");
  const cameraRole = requireString(raw.cameraRole, "cameraRole") as CameraRole;
  if (!["FRONT", "BAGGING", "EXIT"].includes(cameraRole)) throw new Error("CONFIG_cameraRole_INVALID");
  const fromAt = iso(raw.fromAt, "fromAt");
  const toAt = iso(raw.toAt, "toAt");
  if (toAt <= fromAt) throw new Error("CONFIG_WINDOW_INVALID");
  if (toAt.getTime() - fromAt.getTime() > 7 * 24 * 60 * 60 * 1000) throw new Error("CONFIG_WINDOW_EXCEEDS_7_DAYS");
  const sampleFps = Math.min(Math.max(Number(raw.sampleFps ?? 2), 0.25), 10);
  const minimumGapFrames = Math.min(Math.max(Math.trunc(Number(raw.minimumGapFrames ?? 2)), 1), 30);
  const outputDirectory = path.resolve(requireString(raw.outputDirectory, "outputDirectory"));
  if (!Array.isArray(raw.inputs) || raw.inputs.length === 0 || raw.inputs.length > 100) throw new Error("CONFIG_inputs_INVALID");
  const inputs = raw.inputs.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw new Error(`CONFIG_inputs_${index}_INVALID`);
    const item = entry as Record<string, unknown>;
    return {
      path: path.resolve(requireString(item.path, `inputs_${index}_path`)),
      captureStartedAt: iso(item.captureStartedAt, `inputs_${index}_captureStartedAt`).toISOString(),
    };
  });
  return {
    recoveryId,
    closureId,
    siteId,
    cameraRole,
    fromAt: fromAt.toISOString(),
    toAt: toAt.toISOString(),
    sampleFps,
    minimumGapFrames,
    outputDirectory,
    inputs,
  };
}

function observationType(role: CameraRole): ObservationType {
  if (role === "BAGGING") return "ITEM_BAGGED";
  if (role === "EXIT") return "ITEM_EXIT";
  return "ITEM_SEEN";
}

function sanitizeBarcode(value: string) {
  const barcode = value.trim();
  if (!barcode || barcode.length > 160 || /[\x00-\x1f\x7f]/.test(barcode)) return null;
  return barcode;
}

async function decodeFrame(framePath: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("zbarimg", ["--quiet", "--raw", framePath], {
      timeout: 15_000,
      maxBuffer: 1024 * 1024,
    });
    return [...new Set(stdout.split(/\r?\n/).map(sanitizeBarcode).filter((value): value is string => Boolean(value)))];
  } catch (error: any) {
    // zbarimg returns 4 when no symbol is found; that is a normal empty frame.
    if (error?.code === 4 || error?.exitCode === 4) return [];
    const stderr = String(error?.stderr ?? "");
    if (/scanned 0 barcode symbols/i.test(stderr)) return [];
    throw error;
  }
}

async function processInput(config: RecoveryConfig, input: VideoInput, tempRoot: string) {
  const stat = await fs.stat(input.path);
  if (!stat.isFile()) throw new Error(`INPUT_NOT_FILE:${path.basename(input.path)}`);
  const windowStart = new Date(config.fromAt);
  const windowEnd = new Date(config.toAt);
  const captureStart = new Date(input.captureStartedAt);
  const startSeconds = Math.max(0, (windowStart.getTime() - captureStart.getTime()) / 1000);
  const durationSeconds = Math.max(0, (windowEnd.getTime() - Math.max(windowStart.getTime(), captureStart.getTime())) / 1000);
  if (durationSeconds <= 0) return [] as Observation[];

  const inputFingerprint = sha256(`${path.basename(input.path)}|${stat.size}|${stat.mtimeMs}|${input.captureStartedAt}`);
  const inputTemp = path.join(tempRoot, inputFingerprint.slice(0, 16));
  await fs.mkdir(inputTemp, { recursive: true, mode: 0o700 });
  const framePattern = path.join(inputTemp, "frame-%010d.jpg");
  await execFileAsync(
    "ffmpeg",
    [
      "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
      "-ss", startSeconds.toFixed(3), "-i", input.path,
      "-t", durationSeconds.toFixed(3),
      "-vf", `fps=${config.sampleFps}`,
      "-q:v", "2", framePattern,
    ],
    { timeout: Math.max(120_000, Math.min(7_200_000, durationSeconds * 1_500)), maxBuffer: 4 * 1024 * 1024 },
  );

  const frames = (await fs.readdir(inputTemp)).filter(name => /^frame-\d+\.jpg$/.test(name)).sort();
  const lastSeen = new Map<string, number>();
  const observations: Observation[] = [];
  for (let index = 0; index < frames.length; index += 1) {
    const frameName = frames[index]!;
    const frameNumber = index + 1;
    const framePath = path.join(inputTemp, frameName);
    const barcodes = await decodeFrame(framePath);
    for (const skuRef of barcodes) {
      const previous = lastSeen.get(skuRef);
      lastSeen.set(skuRef, frameNumber);
      if (previous !== undefined && frameNumber - previous <= config.minimumGapFrames!) continue;
      const frameBytes = await fs.readFile(framePath);
      const occurredAt = new Date(Math.max(windowStart.getTime(), captureStart.getTime()) + (index / config.sampleFps!) * 1000).toISOString();
      const evidenceHash = sha256(Buffer.concat([frameBytes, Buffer.from(`|${skuRef}|${config.cameraRole}`)]));
      const sourceEventRefHash = sha256(`${inputFingerprint}|${frameNumber}|${skuRef}|${occurredAt}`);
      observations.push({
        id: sha256(`${config.recoveryId}|${config.cameraRole}|${sourceEventRefHash}`).slice(0, 32),
        recoveryId: config.recoveryId,
        closureId: config.closureId,
        siteId: config.siteId,
        cameraRole: config.cameraRole,
        observationType: observationType(config.cameraRole),
        skuRef,
        quantity: 1,
        // Successful checksum-based decoding is strong identity evidence; final
        // completeness is still checked by dual cameras + monetary reconciliation.
        confidence: 0.999,
        occurredAt,
        evidenceHash,
        sourceEventRefHash,
      });
    }
  }
  return observations;
}

async function main() {
  const configIndex = process.argv.indexOf("--config");
  const configArg = configIndex >= 0 ? process.argv[configIndex + 1] : undefined;
  if (!configArg) throw new Error("USAGE: hrb-camera-recovery --config /path/config.json");
  const configPath = path.resolve(configArg);
  if (process.platform !== "win32") {
    const mode = (await fs.stat(configPath)).mode & 0o777;
    if ((mode & 0o077) !== 0) throw new Error("CAMERA_RECOVERY_CONFIG_REQUIRES_0600");
  }
  const config = await loadConfig(configPath);
  if (!(await commandAvailable("ffmpeg"))) throw new Error("FFMPEG_REQUIRED_ON_EDGE_DEVICE");
  if (!(await commandAvailable("zbarimg"))) throw new Error("ZBARIMG_REQUIRED_ON_EDGE_DEVICE");

  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "hrb-camera-recovery-"));
  try {
    const observations: Observation[] = [];
    for (const input of config.inputs) observations.push(...await processInput(config, input, tempRoot));
    observations.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.skuRef.localeCompare(b.skuRef));
    const unique = [...new Map(observations.map(item => [`${item.cameraRole}:${item.sourceEventRefHash}`, item])).values()];
    await fs.mkdir(config.outputDirectory, { recursive: true, mode: 0o700 });
    const outputPath = path.join(config.outputDirectory, `retail-camera-${config.recoveryId}-${config.cameraRole.toLowerCase()}-${Date.now()}-${randomBytes(3).toString("hex")}.json`);
    const payload = {
      entityType: "RETAIL_CAMERA_OBSERVATION",
      generatedAt: new Date().toISOString(),
      recoveryId: config.recoveryId,
      cameraRole: config.cameraRole,
      rawMediaUploaded: false,
      records: unique,
    };
    await fs.writeFile(outputPath, JSON.stringify(payload), { mode: 0o600 });
    console.log(`CAMERA_RECOVERY=PASS`);
    console.log(`CAMERA_ROLE=${config.cameraRole}`);
    console.log(`OBSERVATIONS=${unique.length}`);
    console.log(`RAW_MEDIA_UPLOADED=NO`);
    console.log(`OUTPUT=${outputPath}`);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch(error => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`CAMERA_RECOVERY=FAIL:${message.replace(/[\r\n]+/g, " ")}`);
  process.exit(1);
});
