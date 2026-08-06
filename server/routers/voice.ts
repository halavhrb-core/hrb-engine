import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { assertUserConsent } from "../_core/legalDataAdmission";
import { assertRecordingConsent, assertVoiceExternalProcessingAllowed } from "../_core/privacyGate";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { createPresignedUpload, getStoredObjectBuffer, verifyStoredObject } from "../storage";

const MAX_FILE_SIZE = 16 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg"] as const;

function dbUnavailable(): never {
  throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "خدمة التسجيل الصوتي غير متاحة مؤقتاً" });
}

export const voiceRouter = router({
  getUploadUrl: admittedTenantProcedure
    .input(z.object({
      sessionId: z.string().min(1).max(64),
      mimeType: z.enum(ALLOWED_AUDIO_TYPES),
      fileSizeBytes: z.number().int().positive().max(MAX_FILE_SIZE),
      durationMs: z.number().int().positive().max(30 * 60 * 1000).optional(),
      recordingConsent: z.literal(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user!;
      await assertUserConsent(ctx.tenantId, user.id, "voice_recording");
      assertRecordingConsent(input.recordingConsent);
      const db = await getDb();
      if (!db) dbUnavailable();

      const correlationId = randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
      const extension = input.mimeType === "audio/webm" ? "webm"
        : input.mimeType === "audio/mp4" ? "m4a"
          : input.mimeType === "audio/mpeg" ? "mp3"
            : input.mimeType === "audio/wav" ? "wav" : "ogg";
      const storageKey = `tenants/${ctx.tenantId}/voice/${user.id}/${input.sessionId}/${correlationId}.${extension}`;
      const presigned = await createPresignedUpload({
        key: storageKey,
        contentType: input.mimeType,
        contentLength: input.fileSizeBytes,
      });

      await db.execute(sql`
        INSERT INTO voice_recordings
          (tenant_id, user_id, session_id, storage_key, mime_type, file_size_bytes,
           duration_ms, status, correlation_id, recording_consent_at, created_at)
        VALUES
          (${ctx.tenantId}, ${user.id}, ${input.sessionId}, ${storageKey}, ${input.mimeType},
           ${input.fileSizeBytes}, ${input.durationMs ?? null}, 'uploading', ${correlationId}, NOW(), ${Date.now()})
      `);

      return {
        uploadUrl: presigned.uploadUrl,
        requiredHeaders: presigned.requiredHeaders,
        storageKey,
        correlationId,
        expiresInSeconds: presigned.expiresInSeconds,
        maxSizeBytes: MAX_FILE_SIZE,
        status: "uploading" as const,
      };
    }),

  confirmUpload: admittedTenantProcedure
    .input(z.object({ correlationId: z.string().length(16), storageKey: z.string().min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user!;
      const db = await getDb();
      if (!db) dbUnavailable();

      const result = await db.execute(sql`
        SELECT storage_key, mime_type, file_size_bytes
        FROM voice_recordings
        WHERE tenant_id = ${ctx.tenantId}
          AND user_id = ${user.id}
          AND correlation_id = ${input.correlationId}
          AND storage_key = ${input.storageKey}
          AND status = 'uploading'
        LIMIT 1
      `);
      const row = result.rows[0] as { storage_key: string; mime_type: string; file_size_bytes: number } | undefined;
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على التسجيل" });

      await verifyStoredObject({
        key: row.storage_key,
        expectedContentType: row.mime_type,
        expectedSize: Number(row.file_size_bytes),
      });

      await db.execute(sql`
        UPDATE voice_recordings
        SET status = 'uploaded'
        WHERE tenant_id = ${ctx.tenantId}
          AND user_id = ${user.id}
          AND correlation_id = ${input.correlationId}
      `);
      return { status: "uploaded" as const, correlationId: input.correlationId };
    }),

  transcribe: admittedTenantProcedure
    .input(z.object({ correlationId: z.string().length(16), allowExternalProcessing: z.literal(true) }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.user!;
      await assertUserConsent(ctx.tenantId, user.id, "voice_external_processing");
      assertVoiceExternalProcessingAllowed(input.allowExternalProcessing);
      const db = await getDb();
      if (!db) dbUnavailable();

      const key = process.env.OPENAI_API_KEY?.trim();
      const model = process.env.HRB_OPENAI_TRANSCRIPTION_MODEL?.trim();
      if (!key || !model) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "مزود تحويل الصوت الإنتاجي غير مهيأ" });
      }

      const result = await db.execute(sql`
        SELECT storage_key, mime_type
        FROM voice_recordings
        WHERE tenant_id = ${ctx.tenantId}
          AND user_id = ${user.id}
          AND correlation_id = ${input.correlationId}
          AND status = 'uploaded'
          AND recording_consent_at IS NOT NULL
        LIMIT 1
      `);
      const row = result.rows[0] as { storage_key: string; mime_type: string } | undefined;
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "التسجيل غير جاهز للتحويل" });

      await db.execute(sql`
        UPDATE voice_recordings
        SET status = 'transcribing', external_processing_consent_at = NOW()
        WHERE tenant_id = ${ctx.tenantId}
          AND user_id = ${user.id}
          AND correlation_id = ${input.correlationId}
      `);

      try {
        const audio = await getStoredObjectBuffer(row.storage_key);
        const arrayBuffer = new ArrayBuffer(audio.byteLength);
        new Uint8Array(arrayBuffer).set(audio);
        const form = new FormData();
        form.append("model", model);
        form.append("file", new Blob([arrayBuffer], { type: row.mime_type }), `recording-${input.correlationId}.webm`);
        form.append("response_format", "json");

        const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}` },
          body: form,
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) throw new Error(`TRANSCRIPTION_HTTP_${response.status}`);
        const payload = await response.json() as { text?: unknown; language?: unknown };
        const transcript = typeof payload.text === "string" ? payload.text.trim() : "";
        if (!transcript) throw new Error("TRANSCRIPTION_EMPTY");
        const language = typeof payload.language === "string" ? payload.language.slice(0, 10) : "ar";

        await db.execute(sql`
          UPDATE voice_recordings
          SET status = 'completed', transcript = ${transcript}, transcript_lang = ${language}, error_detail = NULL
          WHERE tenant_id = ${ctx.tenantId}
            AND user_id = ${user.id}
            AND correlation_id = ${input.correlationId}
        `);
        return { status: "completed" as const, correlationId: input.correlationId, transcript, language };
      } catch {
        await db.execute(sql`
          UPDATE voice_recordings
          SET status = 'failed', error_detail = 'TRANSCRIPTION_FAILED'
          WHERE tenant_id = ${ctx.tenantId}
            AND user_id = ${user.id}
            AND correlation_id = ${input.correlationId}
        `).catch(() => undefined);
        throw new TRPCError({ code: "BAD_GATEWAY", message: `تعذر تحويل التسجيل إلى نص [${input.correlationId}]` });
      }
    }),

  list: admittedTenantProcedure
    .input(z.object({
      sessionId: z.string().max(64).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }))
    .query(async ({ ctx, input }) => {
      const user = ctx.user!;
      const db = await getDb();
      if (!db) dbUnavailable();
      const result = input.sessionId
        ? await db.execute(sql`
            SELECT id, session_id, duration_ms, mime_type, file_size_bytes, transcript,
                   transcript_lang, status, correlation_id, created_at
            FROM voice_recordings
            WHERE tenant_id = ${ctx.tenantId} AND user_id = ${user.id}
              AND session_id = ${input.sessionId}
            ORDER BY created_at DESC LIMIT ${input.limit}
          `)
        : await db.execute(sql`
            SELECT id, session_id, duration_ms, mime_type, file_size_bytes, transcript,
                   transcript_lang, status, correlation_id, created_at
            FROM voice_recordings
            WHERE tenant_id = ${ctx.tenantId} AND user_id = ${user.id}
            ORDER BY created_at DESC LIMIT ${input.limit}
          `);
      return { recordings: result.rows, total: result.rows.length };
    }),
});
