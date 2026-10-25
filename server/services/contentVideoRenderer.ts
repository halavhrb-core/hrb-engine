import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const JOB_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const ALLOWED_IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const RECEIPT_VERSION = 1;

export type ContentVideoScene = {
  imagePath: string;
  caption: string;
};

export type ContentVideoRenderInput = {
  workspaceRoot: string;
  jobKey: string;
  scenes: ContentVideoScene[];
  secondsPerScene?: number;
  ffmpegPath?: string;
  ffprobePath?: string;
};

export type ContentVideoReceipt = {
  receiptVersion: number;
  kind: "HRB_SYNTHETIC_LOCAL_VIDEO_RENDER";
  jobKey: string;
  requestSha256: string;
  videoSha256: string;
  replayed: boolean;
  publishState: "NOT_PUBLISHED";
  output: {
    relativePath: string;
    bytes: number;
    container: "mp4";
    durationSeconds: number;
    video: { codec: string; width: number; height: number; pixelFormat?: string };
    audio: { codec: string; channels: number; sampleRate: number };
  };
  sources: Array<{ relativePath: string; sha256: string }>;
  tools: { ffmpeg: string; ffprobe: string };
};

function fail(code: string): never {
  throw new Error(code);
}

function sha256Bytes(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function resolveInside(root: string, candidate: string): string {
  const rootReal = realpathSync(root);
  const candidateReal = realpathSync(candidate);
  const relative = path.relative(rootReal, candidateReal);
  if (relative === "" || relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) {
    fail("CONTENT_VIDEO_SOURCE_OUTSIDE_WORKSPACE");
  }
  return candidateReal;
}

function cleanCaption(value: string): string {
  const clean = value.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 180 || clean.includes("\0")) fail("CONTENT_VIDEO_CAPTION_INVALID");
  return clean;
}

function srtTime(seconds: number): string {
  const wholeMilliseconds = Math.round(seconds * 1000);
  const milliseconds = wholeMilliseconds % 1000;
  const totalSeconds = Math.floor(wholeMilliseconds / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(milliseconds).padStart(3, "0")}`;
}

function toolVersion(executable: string): string {
  try {
    return execFileSync(executable, ["-version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
      .split("\n")[0]
      .trim();
  } catch {
    fail(`CONTENT_VIDEO_TOOL_UNAVAILABLE:${path.basename(executable)}`);
  }
}

function inspectVideo(ffprobePath: string, videoPath: string) {
  let parsed: {
    streams?: Array<Record<string, unknown>>;
    format?: Record<string, unknown>;
  };
  try {
    parsed = JSON.parse(
      execFileSync(
        ffprobePath,
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration:stream=codec_type,codec_name,width,height,pix_fmt,sample_rate,channels",
          "-of",
          "json",
          videoPath,
        ],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
  } catch {
    fail("CONTENT_VIDEO_FFPROBE_FAILED");
  }

  const streams = parsed.streams ?? [];
  const video = streams.find(stream => stream.codec_type === "video");
  const audio = streams.find(stream => stream.codec_type === "audio");
  const durationSeconds = Number(parsed.format?.duration);
  if (
    !video ||
    !audio ||
    video.codec_name !== "h264" ||
    Number(video.width) !== 720 ||
    Number(video.height) !== 1280 ||
    audio.codec_name !== "aac" ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    fail("CONTENT_VIDEO_PROBE_CONTRACT_FAILED");
  }
  return {
    durationSeconds,
    video: {
      codec: String(video.codec_name),
      width: Number(video.width),
      height: Number(video.height),
      pixelFormat: video.pix_fmt ? String(video.pix_fmt) : undefined,
    },
    audio: {
      codec: String(audio.codec_name),
      channels: Number(audio.channels),
      sampleRate: Number(audio.sample_rate),
    },
  };
}

function readExistingReceipt(receiptPath: string): ContentVideoReceipt {
  try {
    return JSON.parse(readFileSync(receiptPath, "utf8")) as ContentVideoReceipt;
  } catch {
    fail("CONTENT_VIDEO_RECEIPT_CORRUPT");
  }
}

export function renderLocalContentVideo(input: ContentVideoRenderInput): ContentVideoReceipt {
  if (!JOB_KEY.test(input.jobKey)) fail("CONTENT_VIDEO_JOB_KEY_INVALID");
  if (!Array.isArray(input.scenes) || input.scenes.length < 1 || input.scenes.length > 6) {
    fail("CONTENT_VIDEO_SCENE_COUNT_INVALID");
  }
  const secondsPerScene = input.secondsPerScene ?? 3;
  if (!Number.isInteger(secondsPerScene) || secondsPerScene < 1 || secondsPerScene > 10) {
    fail("CONTENT_VIDEO_SCENE_DURATION_INVALID");
  }
  if (secondsPerScene * input.scenes.length > 60) fail("CONTENT_VIDEO_TOTAL_DURATION_INVALID");

  const workspaceRoot = realpathSync(input.workspaceRoot);
  const ffmpegPath = input.ffmpegPath ?? "ffmpeg";
  const ffprobePath = input.ffprobePath ?? "ffprobe";
  const ffmpegVersion = toolVersion(ffmpegPath);
  const ffprobeVersion = toolVersion(ffprobePath);

  const normalizedScenes = input.scenes.map(scene => {
    const sourcePath = resolveInside(workspaceRoot, scene.imagePath);
    if (!statSync(sourcePath).isFile() || !ALLOWED_IMAGE_EXTENSIONS.has(path.extname(sourcePath).toLowerCase())) {
      fail("CONTENT_VIDEO_SOURCE_TYPE_INVALID");
    }
    return {
      sourcePath,
      relativePath: path.relative(workspaceRoot, sourcePath).split(path.sep).join("/"),
      sha256: sha256Bytes(readFileSync(sourcePath)),
      caption: cleanCaption(scene.caption),
    };
  });

  const requestSha256 = sha256Bytes(
    canonicalJson({
      contract: "HRB_CONTENT_VIDEO_RENDER_V1",
      height: 1280,
      scenes: normalizedScenes.map(scene => ({
        caption: scene.caption,
        relativePath: scene.relativePath,
        sha256: scene.sha256,
      })),
      secondsPerScene,
      width: 720,
    }),
  );

  const outputRoot = path.join(workspaceRoot, "artifacts", "content-video");
  const jobDirectory = path.join(outputRoot, input.jobKey);
  mkdirSync(jobDirectory, { recursive: true });
  const videoPath = path.join(jobDirectory, "video.mp4");
  const receiptPath = path.join(jobDirectory, "receipt.json");

  if (existsSync(receiptPath)) {
    const receipt = readExistingReceipt(receiptPath);
    if (receipt.requestSha256 !== requestSha256) fail("CONTENT_VIDEO_IDEMPOTENCY_CONFLICT");
    if (!existsSync(videoPath) || sha256Bytes(readFileSync(videoPath)) !== receipt.videoSha256) {
      fail("CONTENT_VIDEO_RECEIPT_CORRUPT");
    }
    return { ...receipt, replayed: true };
  }
  if (existsSync(videoPath)) fail("CONTENT_VIDEO_OUTPUT_WITHOUT_RECEIPT");

  const token = `${process.pid}-${Date.now()}`;
  const temporaryVideoName = `video.${token}.tmp.mp4`;
  const temporaryReceiptName = `receipt.${token}.tmp.json`;
  const temporarySrtName = `captions.${token}.srt`;
  const temporaryVideoPath = path.join(jobDirectory, temporaryVideoName);
  const temporaryReceiptPath = path.join(jobDirectory, temporaryReceiptName);
  const temporarySrtPath = path.join(jobDirectory, temporarySrtName);

  const subtitles = normalizedScenes
    .map((scene, index) => {
      const start = index * secondsPerScene;
      const end = (index + 1) * secondsPerScene;
      return `${index + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${scene.caption}\n`;
    })
    .join("\n");
  writeFileSync(temporarySrtPath, subtitles, { encoding: "utf8", flag: "wx" });

  const argumentsList: string[] = ["-hide_banner", "-loglevel", "error", "-y"];
  for (const scene of normalizedScenes) {
    argumentsList.push("-loop", "1", "-t", String(secondsPerScene), "-i", scene.sourcePath);
  }
  argumentsList.push("-f", "lavfi", "-t", String(secondsPerScene * normalizedScenes.length), "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");

  const filters = normalizedScenes.map(
    (_scene, index) =>
      `[${index}:v]scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=0x111827,setsar=1,fps=25,format=yuv420p[v${index}]`,
  );
  const concatInputs = normalizedScenes.map((_scene, index) => `[v${index}]`).join("");
  filters.push(`${concatInputs}concat=n=${normalizedScenes.length}:v=1:a=0[base]`);
  filters.push(
    `[base]subtitles=filename=${temporarySrtName}:force_style='FontName=DejaVu Sans,FontSize=28,PrimaryColour=&H00FFFFFF,OutlineColour=&H00111827,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=72'[video]`,
  );

  argumentsList.push(
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[video]",
    "-map",
    `${normalizedScenes.length}:a`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    "-shortest",
    temporaryVideoName,
  );

  try {
    execFileSync(ffmpegPath, argumentsList, {
      cwd: jobDirectory,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });
    const inspection = inspectVideo(ffprobePath, temporaryVideoPath);
    const receipt: ContentVideoReceipt = {
      receiptVersion: RECEIPT_VERSION,
      kind: "HRB_SYNTHETIC_LOCAL_VIDEO_RENDER",
      jobKey: input.jobKey,
      requestSha256,
      videoSha256: sha256Bytes(readFileSync(temporaryVideoPath)),
      replayed: false,
      publishState: "NOT_PUBLISHED",
      output: {
        relativePath: path.relative(workspaceRoot, videoPath).split(path.sep).join("/"),
        bytes: statSync(temporaryVideoPath).size,
        container: "mp4",
        ...inspection,
      },
      sources: normalizedScenes.map(scene => ({ relativePath: scene.relativePath, sha256: scene.sha256 })),
      tools: { ffmpeg: ffmpegVersion, ffprobe: ffprobeVersion },
    };
    writeFileSync(temporaryReceiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    renameSync(temporaryVideoPath, videoPath);
    renameSync(temporaryReceiptPath, receiptPath);
    return receipt;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("CONTENT_VIDEO_")) throw error;
    fail("CONTENT_VIDEO_RENDER_FAILED");
  } finally {
    rmSync(temporarySrtPath, { force: true });
    rmSync(temporaryVideoPath, { force: true });
    rmSync(temporaryReceiptPath, { force: true });
  }
}
