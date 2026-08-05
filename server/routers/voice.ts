import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { transcribeAudio } from "../_core/voiceTranscription";
import { storagePut, storageGet } from "../storage";
import { ENV } from "../_core/env";

export const voiceRouter = router({
  // الخطوة 1: الحصول على presigned URL لرفع الصوت مباشرة من المتصفح
  getUploadUrl: protectedProcedure
    .input(z.object({
      filename: z.string().min(1).max(200),
      contentType: z.enum(["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg"]),
      sizeBytes: z.number().int().positive().max(50 * 1024 * 1024), // max 50MB
    }))
    .mutation(async ({ input }) => {
      const ext = input.filename.split(".").pop() ?? "webm";
      const key = `voice/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { forgeApiUrl, forgeApiKey } = { forgeApiUrl: ENV.forgeApiUrl, forgeApiKey: ENV.forgeApiKey };
      if (!forgeApiUrl || !forgeApiKey) {
        throw new Error("Storage not configured");
      }
      // Get presigned PUT URL
      const presignUrl = new URL("v1/storage/presign/put", forgeApiUrl.replace(/\/+$/, "") + "/");
      presignUrl.searchParams.set("path", key);
      const resp = await fetch(presignUrl, {
        headers: { Authorization: `Bearer ${forgeApiKey}` },
      });
      if (!resp.ok) throw new Error(`Presign failed: ${resp.status}`);
      const { url: s3PutUrl } = await resp.json() as { url: string };
      return {
        uploadUrl: s3PutUrl,
        storageKey: key,
        storageUrl: `/manus-storage/${key}`,
      };
    }),

  // الخطوة 2: تحويل الصوت إلى نص بعد الرفع
  transcribe: protectedProcedure
    .input(z.object({
      storageKey: z.string().min(1),
      language: z.string().optional(),
      prompt: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { url: audioUrl } = await storageGet(input.storageKey);
      const fullUrl = `${ENV.forgeApiUrl?.replace(/\/+$/, "") ?? ""}${audioUrl}`;
      const result = await transcribeAudio({
        audioUrl: fullUrl,
        language: input.language,
        prompt: input.prompt,
      });
      if ("error" in result) {
        throw new Error(result.error);
      }
      return {
        text: result.text,
        language: result.language,
        duration: result.duration,
        segments: result.segments,
      };
    }),

  // اختبار خدمة التسجيل الصوتي (بدون استدعاء API مدفوع)
  serviceStatus: protectedProcedure.query(async () => {
    const hasForge = !!(ENV.forgeApiUrl && ENV.forgeApiKey);
    return {
      available: hasForge,
      status: hasForge ? "READY" : "NOT_CONFIGURED",
      message: hasForge
        ? "خدمة التسجيل الصوتي جاهزة — Whisper عبر Manus Forge"
        : "BUILT_IN_FORGE_API_URL أو BUILT_IN_FORGE_API_KEY غير مضبوط",
      maxFileSizeMB: 50,
      supportedFormats: ["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav"],
    };
  }),
});
