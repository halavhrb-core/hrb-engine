import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { documentExtractions } from '../../drizzle/schema';
import { eq, and, desc } from 'drizzle-orm';
import { invokeLLM } from '../_core/llm';

export const documentExtractionsRouter = router({
  list: protectedProcedure
    .input(z.object({ documentId: z.number().optional(), requiresReview: z.boolean().optional() }))
    .query(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      const conditions: any[] = [eq(documentExtractions.tenantId, tenantId)];
      if (input.documentId) conditions.push(eq(documentExtractions.documentId, input.documentId));
      if (input.requiresReview !== undefined) conditions.push(eq(documentExtractions.requiresReview, input.requiresReview));
      return db.select().from(documentExtractions).where(and(...conditions)).orderBy(desc(documentExtractions.createdAt)).limit(50);
    }),

  /** استخراج البيانات من مستند باستخدام LLM */
  extract: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      extractionType: z.enum(['invoice', 'contract', 'receipt', 'id_card', 'other']).default('invoice'),
      rawText: z.string().max(10000),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;

      const prompt = `استخرج البيانات المالية من النص التالي وأعد JSON:
نوع المستند: ${input.extractionType}
النص: ${input.rawText}

أعد JSON بهذا الشكل:
{
  "amount": رقم,
  "date": "YYYY-MM-DD",
  "party": "اسم الطرف",
  "description": "الوصف",
  "vatAmount": رقم أو null,
  "invoiceNumber": "رقم" أو null,
  "entryType": "income|expense|asset|liability",
  "confidence": رقم بين 0 و 1
}`;

      let structuredData: any = null;
      let confidenceScore = 0;
      let requiresReview = true;

      try {
        const result = await invokeLLM({ messages: [{ role: 'user', content: prompt }], responseFormat: { type: 'json_object' } });
        const rawContent = result.choices?.[0]?.message?.content; const content = typeof rawContent === 'string' ? rawContent : '{}';
        structuredData = JSON.parse(content);
        confidenceScore = structuredData.confidence ?? 0.5;
        requiresReview = confidenceScore < 0.8;
      } catch {
        requiresReview = true;
      }

      const riskLevel = confidenceScore >= 0.9 ? 'low' : confidenceScore >= 0.7 ? 'medium' : confidenceScore >= 0.5 ? 'high' : 'critical';

      return db.insert(documentExtractions).values({
        tenantId,
        documentId: input.documentId,
        extractionType: input.extractionType,
        rawData: { text: input.rawText },
        structuredData,
        confidenceScore,
        riskLevel: riskLevel as any,
        requiresReview,
        status: 'completed',
      });
    }),

  review: protectedProcedure
    .input(z.object({ id: z.number(), approved: z.boolean(), correctedData: z.any().optional() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.update(documentExtractions)
        .set({
          status: 'reviewed',
          requiresReview: false,
          reviewedBy: userId,
          reviewedAt: new Date(),
          structuredData: input.correctedData,
        })
        .where(and(eq(documentExtractions.id, input.id), eq(documentExtractions.tenantId, tenantId)));
    }),
});
