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
import { buildExecutionTruth } from "../../shared/execution-truth.ts";

const JOB_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const ALLOWED_IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_AUDIO_EXTENSIONS = new Set([".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg"]);
const RECEIPT_VERSION = 3;

export type ContentVideoScene = {
  imagePath: string;
  caption: string;
};

export type ContentVideoRenderInput = {
  workspaceRoot: string;
  jobKey: string;
  executionMode: "SYNTHETIC" | "AUTHORIZED_LOCAL";
  scenes: ContentVideoScene[];
  secondsPerScene?: number;
  narrationPath?: string;
  ffmpegPath?: string;
  ffprobePath?: string;
};

export type ContentVideoReceipt = {
  receiptVersion: number;
  kind: "HRB_LOCAL_VIDEO_RENDER";
  jobKey: string;
  requestSha256: string;
  videoSha256: string;
  replayed: boolean;
  publishState: "NOT_PUBLISHED";
  executionMode: "SYNTHETIC" | "AUTHORIZED_LOCAL";
  truth: ReturnType<typeof buildExecutionTruth>;
  output: {
    relativePath: string;
    bytes: number;
    container: "mp4";
    durationSeconds: number;
    video: { codec: string; width: number; height: number; pixelFormat?: string };
    audio: {
      codec: string;
      channels: number;
      sampleRate: number;
      source: "authorized-local" | "synthetic-silence";
      sourceRelativePath?: string;
      sourceSha256?: string;
    };
  };
  sources: Array<{ relativePath: string; sha256: string }>;
  review: {
    previewRelativePath: string;
    previewSha256: string;
    htmlRelativePath: string;
    htmlSha256: string;
    state: "AWAITING_OWNER_REVIEW";
  };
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

function inspectAudioSource(ffprobePath: string, audioPath: string): { codec: string; durationSeconds: number } {
  let parsed: { streams?: Array<Record<string, unknown>>; format?: Record<string, unknown> };
  try {
    parsed = JSON.parse(
      execFileSync(
        ffprobePath,
        ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name", "-of", "json", audioPath],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
  } catch {
    fail("CONTENT_VIDEO_NARRATION_PROBE_FAILED");
  }
  const audio = (parsed.streams ?? []).find(stream => stream.codec_type === "audio");
  const durationSeconds = Number(parsed.format?.duration);
  if (!audio || !audio.codec_name || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 60) {
    fail("CONTENT_VIDEO_NARRATION_STREAM_INVALID");
  }
  return { codec: String(audio.codec_name), durationSeconds };
}

function makeReviewHtml(input: {
  jobKey: string;
  durationSeconds: number;
  sceneCount: number;
  videoSha256: string;
  previewSha256: string;
  audioSource: "authorized-local" | "synthetic-silence";
}): string {
  const audioLabel = input.audioSource === "authorized-local" ? "تعليق صوتي محلي مأذون" : "مسار صامت اصطناعي";
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>مراجعة فيديو HRB</title>
  <style>body{font-family:system-ui,sans-serif;background:#111827;color:#fff;max-width:760px;margin:auto;padding:24px}video{width:100%;max-height:70vh;background:#000}.state{color:#fde047;font-weight:700}code{overflow-wrap:anywhere}dl{display:grid;grid-template-columns:max-content 1fr;gap:8px 16px}</style>
</head>
<body>
  <h1>معاينة فيديو المنتج</h1>
  <p class="state">بانتظار مراجعة المالك — غير منشور</p>
  <video controls preload="metadata" poster="preview.jpg" src="video.mp4"></video>
  <dl>
    <dt>المهمة</dt><dd>${input.jobKey}</dd>
    <dt>المشاهد</dt><dd>${input.sceneCount}</dd>
    <dt>المدة</dt><dd>${input.durationSeconds.toFixed(3)} ثانية</dd>
    <dt>الصوت</dt><dd>${audioLabel}</dd>
    <dt>بصمة الفيديو</dt><dd><code>${input.videoSha256}</code></dd>
    <dt>بصمة المعاينة</dt><dd><code>${input.previewSha256}</code></dd>
  </dl>
</body>
</html>
`;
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
  if (!(["SYNTHETIC", "AUTHORIZED_LOCAL"] as const).includes(input.executionMode)) {
    fail("CONTENT_VIDEO_EXECUTION_MODE_INVALID");
  }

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

  const normalizedNarration = input.narrationPath
    ? (() => {
        const sourcePath = resolveInside(workspaceRoot, input.narrationPath!);
        if (!statSync(sourcePath).isFile() || !ALLOWED_AUDIO_EXTENSIONS.has(path.extname(sourcePath).toLowerCase())) {
          fail("CONTENT_VIDEO_NARRATION_TYPE_INVALID");
        }
        const probe = inspectAudioSource(ffprobePath, sourcePath);
        return {
          sourcePath,
          relativePath: path.relative(workspaceRoot, sourcePath).split(path.sep).join("/"),
          sha256: sha256Bytes(readFileSync(sourcePath)),
          ...probe,
        };
      })()
    : null;

  const requestSha256 = sha256Bytes(
    canonicalJson({
      contract: "HRB_CONTENT_VIDEO_RENDER_V3",
      executionMode: input.executionMode,
      height: 1280,
      scenes: normalizedScenes.map(scene => ({
        caption: scene.caption,
        relativePath: scene.relativePath,
        sha256: scene.sha256,
      })),
      narration: normalizedNarration
        ? {
            relativePath: normalizedNarration.relativePath,
            sha256: normalizedNarration.sha256,
          }
        : null,
      secondsPerScene,
      width: 720,
    }),
  );

  const outputRoot = path.join(workspaceRoot, "artifacts", "content-video");
  const jobDirectory = path.join(outputRoot, input.jobKey);
  mkdirSync(jobDirectory, { recursive: true });
  const videoPath = path.join(jobDirectory, "video.mp4");
  const previewPath = path.join(jobDirectory, "preview.jpg");
  const reviewHtmlPath = path.join(jobDirectory, "review.html");
  const receiptPath = path.join(jobDirectory, "receipt.json");

  if (existsSync(receiptPath)) {
    const receipt = readExistingReceipt(receiptPath);
    if (receipt.requestSha256 !== requestSha256) fail("CONTENT_VIDEO_IDEMPOTENCY_CONFLICT");
    if (
      receipt.receiptVersion !== RECEIPT_VERSION ||
      !existsSync(videoPath) ||
      sha256Bytes(readFileSync(videoPath)) !== receipt.videoSha256 ||
      !existsSync(previewPath) ||
      sha256Bytes(readFileSync(previewPath)) !== receipt.review?.previewSha256 ||
      !existsSync(reviewHtmlPath) ||
      sha256Bytes(readFileSync(reviewHtmlPath)) !== receipt.review?.htmlSha256
    ) {
      fail("CONTENT_VIDEO_RECEIPT_CORRUPT");
    }
    return { ...receipt, replayed: true };
  }
  if (existsSync(videoPath) || existsSync(previewPath) || existsSync(reviewHtmlPath)) {
    fail("CONTENT_VIDEO_OUTPUT_WITHOUT_RECEIPT");
  }

  const token = `${process.pid}-${Date.now()}`;
  const temporaryVideoName = `video.${token}.tmp.mp4`;
  const temporaryPreviewName = `preview.${token}.tmp.jpg`;
  const temporaryReviewName = `review.${token}.tmp.html`;
  const temporaryReceiptName = `receipt.${token}.tmp.json`;
  const temporarySrtName = `captions.${token}.srt`;
  const temporaryVideoPath = path.join(jobDirectory, temporaryVideoName);
  const temporaryPreviewPath = path.join(jobDirectory, temporaryPreviewName);
  const temporaryReviewPath = path.join(jobDirectory, temporaryReviewName);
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
  const totalDuration = secondsPerScene * normalizedScenes.length;
  if (normalizedNarration) {
    argumentsList.push("-i", normalizedNarration.sourcePath);
  } else {
    argumentsList.push("-f", "lavfi", "-t", String(totalDuration), "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
  }

  const filters = normalizedScenes.map(
    (_scene, index) =>
      `[${index}:v]scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=0x111827,setsar=1,fps=25,format=yuv420p[v${index}]`,
  );
  const concatInputs = normalizedScenes.map((_scene, index) => `[v${index}]`).join("");
  filters.push(`${concatInputs}concat=n=${normalizedScenes.length}:v=1:a=0[base]`);
  filters.push(
    `[base]subtitles=filename=${temporarySrtName}:force_style='FontName=DejaVu Sans,FontSize=28,PrimaryColour=&H00FFFFFF,OutlineColour=&H00111827,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=72'[video]`,
  );
  const audioInputIndex = normalizedScenes.length;
  if (normalizedNarration) {
    filters.push(
      `[${audioInputIndex}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,loudnorm=I=-16:LRA=11:TP=-1.5,aresample=48000,apad,atrim=duration=${totalDuration}[audio]`,
    );
  } else {
    filters.push(`[${audioInputIndex}:a]atrim=duration=${totalDuration}[audio]`);
  }

  argumentsList.push(
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[video]",
    "-map",
    "[audio]",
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
    execFileSync(
      ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        String(totalDuration / 2),
        "-i",
        temporaryVideoPath,
        "-frames:v",
        "1",
        "-q:v",
        "2",
        temporaryPreviewPath,
      ],
      { cwd: jobDirectory, stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 },
    );
    const videoSha256 = sha256Bytes(readFileSync(temporaryVideoPath));
    const previewSha256 = sha256Bytes(readFileSync(temporaryPreviewPath));
    const reviewHtml = makeReviewHtml({
      jobKey: input.jobKey,
      durationSeconds: inspection.durationSeconds,
      sceneCount: normalizedScenes.length,
      videoSha256,
      previewSha256,
      audioSource: normalizedNarration ? "authorized-local" : "synthetic-silence",
    });
    writeFileSync(temporaryReviewPath, reviewHtml, { encoding: "utf8", flag: "wx" });
    const receipt: ContentVideoReceipt = {
      receiptVersion: RECEIPT_VERSION,
      kind: "HRB_LOCAL_VIDEO_RENDER",
      jobKey: input.jobKey,
      requestSha256,
      videoSha256,
      replayed: false,
      publishState: "NOT_PUBLISHED",
      executionMode: input.executionMode,
      truth: buildExecutionTruth({
        commandRef: "VIDEO_COMPOSE",
        attempted: true,
        receiptRef: `local-video:${input.jobKey}:${requestSha256}`,
        simulation: input.executionMode === "SYNTHETIC",
      }),
      output: {
        relativePath: path.relative(workspaceRoot, videoPath).split(path.sep).join("/"),
        bytes: statSync(temporaryVideoPath).size,
        container: "mp4",
        ...inspection,
        audio: {
          ...inspection.audio,
          source: normalizedNarration ? "authorized-local" : "synthetic-silence",
          ...(normalizedNarration
            ? {
                sourceRelativePath: normalizedNarration.relativePath,
                sourceSha256: normalizedNarration.sha256,
              }
            : {}),
        },
      },
      sources: normalizedScenes.map(scene => ({ relativePath: scene.relativePath, sha256: scene.sha256 })),
      review: {
        previewRelativePath: path.relative(workspaceRoot, previewPath).split(path.sep).join("/"),
        previewSha256,
        htmlRelativePath: path.relative(workspaceRoot, reviewHtmlPath).split(path.sep).join("/"),
        htmlSha256: sha256Bytes(reviewHtml),
        state: "AWAITING_OWNER_REVIEW",
      },
      tools: { ffmpeg: ffmpegVersion, ffprobe: ffprobeVersion },
    };
    writeFileSync(temporaryReceiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    renameSync(temporaryVideoPath, videoPath);
    renameSync(temporaryPreviewPath, previewPath);
    renameSync(temporaryReviewPath, reviewHtmlPath);
    renameSync(temporaryReceiptPath, receiptPath);
    return receipt;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("CONTENT_VIDEO_")) throw error;
    fail("CONTENT_VIDEO_RENDER_FAILED");
  } finally {
    rmSync(temporarySrtPath, { force: true });
    rmSync(temporaryVideoPath, { force: true });
    rmSync(temporaryPreviewPath, { force: true });
    rmSync(temporaryReviewPath, { force: true });
    rmSync(temporaryReceiptPath, { force: true });
  }
}
