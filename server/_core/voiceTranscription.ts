import { hrbTranscribeAudio } from "./aiAudioGateway";
import { getAiExecutionContext } from "./aiExecutionContext";

export type TranscribeOptions = {
  audioUrl: string;
  language?: string;
  prompt?: string;
};

export type WhisperSegment = {
  id: number;
  seek: number;
  start: number;
  end: number;
  text: string;
  tokens: number[];
  temperature: number;
  avg_logprob: number;
  compression_ratio: number;
  no_speech_prob: number;
};

export type WhisperResponse = {
  task: "transcribe";
  language: string;
  duration: number;
  text: string;
  segments: WhisperSegment[];
};

export type TranscriptionResponse = WhisperResponse;

export type TranscriptionError = {
  error: string;
  code:
    | "FILE_TOO_LARGE"
    | "INVALID_FORMAT"
    | "TRANSCRIPTION_FAILED"
    | "UPLOAD_FAILED"
    | "SERVICE_ERROR";
  details?: string;
};

const MAX_AUDIO_BYTES = 16 * 1024 * 1024;

function getFileExtension(mimeType: string): string {
  const mimeToExt: Record<string, string> = {
    "audio/webm": "webm",
    "audio/mp3": "mp3",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/wave": "wav",
    "audio/ogg": "ogg",
    "audio/m4a": "m4a",
    "audio/mp4": "m4a",
  };
  return mimeToExt[mimeType] || "audio";
}

function isWhisperSegment(value: unknown): value is WhisperSegment {
  if (!value || typeof value !== "object") return false;
  const segment = value as Record<string, unknown>;
  return (
    typeof segment.id === "number" &&
    typeof segment.start === "number" &&
    typeof segment.end === "number" &&
    typeof segment.text === "string"
  );
}

/**
 * Legacy compatibility adapter. Provider credentials and provider network calls
 * are owned by the HRB AI gateway. This helper may only execute from an admitted
 * tenant procedure because it requires the AsyncLocalStorage AI context.
 */
export async function transcribeAudio(
  options: TranscribeOptions,
): Promise<TranscriptionResponse | TranscriptionError> {
  const context = getAiExecutionContext();
  if (!context) {
    return {
      error: "Voice transcription requires an admitted HRB execution context",
      code: "SERVICE_ERROR",
      details: "AI_EXECUTION_CONTEXT_REQUIRED",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(options.audioUrl);
  } catch {
    return {
      error: "Invalid audio URL",
      code: "INVALID_FORMAT",
    };
  }
  if (parsed.protocol !== "https:") {
    return {
      error: "Audio URL must use HTTPS",
      code: "INVALID_FORMAT",
    };
  }

  let audio: Buffer;
  let mimeType: string;
  try {
    const response = await fetch(parsed, {
      signal: AbortSignal.timeout(30_000),
      redirect: "error",
    });
    if (!response.ok) {
      return {
        error: "Failed to download audio file",
        code: "INVALID_FORMAT",
        details: `HTTP ${response.status}`,
      };
    }
    const length = Number(response.headers.get("content-length") || 0);
    if (Number.isFinite(length) && length > MAX_AUDIO_BYTES) {
      return {
        error: "Audio file exceeds maximum size limit",
        code: "FILE_TOO_LARGE",
      };
    }
    audio = Buffer.from(await response.arrayBuffer());
    if (audio.byteLength > MAX_AUDIO_BYTES) {
      return {
        error: "Audio file exceeds maximum size limit",
        code: "FILE_TOO_LARGE",
      };
    }
    mimeType = response.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
  } catch {
    return {
      error: "Failed to fetch audio file",
      code: "SERVICE_ERROR",
    };
  }

  try {
    const transcription = await hrbTranscribeAudio({
      tenantId: context.tenantId,
      userId: context.userId,
      audio,
      mimeType,
      fileName: `audio.${getFileExtension(mimeType)}`,
      language: options.language,
      prompt: options.prompt,
      requestKind: "legacy_voice_transcription",
      externalProcessingApproved: context.externalProcessingApproved,
    });
    return {
      task: "transcribe",
      language: transcription.language,
      duration: transcription.duration,
      text: transcription.text,
      segments: transcription.segments.filter(isWhisperSegment),
    };
  } catch {
    return {
      error: "Voice transcription failed",
      code: "TRANSCRIPTION_FAILED",
    };
  }
}
