import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { ENV } from "../_core/env";

/**
 * Storage presign router — يُصدر presigned PUT URLs للرفع المباشر من المتصفح
 * لا يخزن بيانات، لا يستدعي API مدفوع، يتحقق فقط من الـ forge credentials
 */
export const storagePresignRouter = router({
  put: protectedProcedure
    .input(z.object({
      key: z.string().min(1).max(500),
      contentType: z.string().min(1).max(100),
    }))
    .mutation(async ({ input }) => {
      const { forgeApiUrl, forgeApiKey } = { forgeApiUrl: ENV.forgeApiUrl, forgeApiKey: ENV.forgeApiKey };
      if (!forgeApiUrl || !forgeApiKey) {
        throw new Error("Storage service not configured (BUILT_IN_FORGE_API_URL missing)");
      }
      const presignUrl = new URL("v1/storage/presign/put", forgeApiUrl.replace(/\/+$/, "") + "/");
      presignUrl.searchParams.set("path", input.key);
      const resp = await fetch(presignUrl.toString(), {
        headers: { Authorization: `Bearer ${forgeApiKey}` },
      });
      if (!resp.ok) throw new Error(`Presign failed: ${resp.status} ${resp.statusText}`);
      const { url } = await resp.json() as { url: string };
      return { uploadUrl: url, storageKey: input.key, storageUrl: `/manus-storage/${input.key}` };
    }),

  get: protectedProcedure
    .input(z.object({ key: z.string().min(1) }))
    .query(async ({ input }) => {
      const { forgeApiUrl, forgeApiKey } = { forgeApiUrl: ENV.forgeApiUrl, forgeApiKey: ENV.forgeApiKey };
      if (!forgeApiUrl || !forgeApiKey) throw new Error("Storage not configured");
      const presignUrl = new URL("v1/storage/presign/get", forgeApiUrl.replace(/\/+$/, "") + "/");
      presignUrl.searchParams.set("path", input.key);
      const resp = await fetch(presignUrl.toString(), {
        headers: { Authorization: `Bearer ${forgeApiKey}` },
      });
      if (!resp.ok) throw new Error(`Presign GET failed: ${resp.status}`);
      const { url } = await resp.json() as { url: string };
      return { downloadUrl: url };
    }),
});
