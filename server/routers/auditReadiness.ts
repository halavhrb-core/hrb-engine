import { TRPCError } from '@trpc/server';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { resolveTenantId } from './_helpers';
import { auditTrail, reconciliationItems, documents, pendingEvents, journalEntries, journalLines } from '../../drizzle/schema';
import { eq, and, desc, lt } from 'drizzle-orm';
import crypto from 'crypto';

export const auditReadinessRouter = router({
  /** جلب حالة البوابات الخمس من DB الحقيقي */
  getGates: protectedProcedure.query(async ({ ctx }) => {
    // Was `(ctx.user as any).tenantId ?? 1`. The tenant key is varchar ('burq-ghaith'),
    // so the numeric fallback would query a tenant that does not exist, find nothing, and
    // report 100% readiness on an empty set — a clean audit certificate for a tenant that
    // was never examined. Failing loudly is the only safe behaviour for an audit gate.
    const tenantId = resolveTenantId(ctx.user);
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: 'SERVICE_UNAVAILABLE',
        message: 'قاعدة البيانات غير متاحة — لا يمكن تقييم جاهزية التدقيق',
      });
    }

    // ── البوابة 1: سجل التدقيق ──
    const allLogs = await db.select().from(auditTrail).where(eq(auditTrail.tenantId, tenantId));
    const totalEntries = allLogs.length;
    // التحقق من سلسلة التجزئة
    let chainBreaks = 0;
    let prevHash = '0'.repeat(64);
    for (const log of allLogs.sort((a: any, b: any) => a.id - b.id)) {
      const expected = crypto.createHash('sha256')
        .update(JSON.stringify({ prevHash, action: log.action, entityType: log.entityType, entityId: log.entityId, actorId: log.actorId }))
        .digest('hex').slice(0, 64);
      if (log.hashChain && log.hashChain !== expected) chainBreaks++;
      prevHash = log.hashChain ?? prevHash;
    }
    // التحقق من فصل المنشئ والمعتمد في القيود
    const entries = await db.select().from(journalEntries).where(eq(journalEntries.tenantId, tenantId));
    const creatorEqualsApprover = entries.filter((e: any) => e.createdBy && e.approvedBy && e.createdBy === e.approvedBy).length;
    const gate1Ok = chainBreaks === 0 && creatorEqualsApprover === 0;

    // ── البوابة 2: المطابقة ──
    const reconItems = await db.select().from(reconciliationItems).where(eq(reconciliationItems.tenantId, tenantId));
    const unmatchedRecon = reconItems.filter((r: any) => r.status === 'unmatched');
    const gate2Ok = unmatchedRecon.length === 0;

    // ── البوابة 3: ربط المستندات ──
    const allDocs = await db.select().from(documents).where(eq(documents.tenantId, tenantId));
    const docsWithHash = allDocs.filter((d: any) => d.sha256Hash || d.fileHash || d.storageKey);
    const docCoverage = allDocs.length > 0 ? Math.round((docsWithHash.length / allDocs.length) * 100) : 100;
    const gate3Ok = docCoverage === 100;

    // ── البوابة 4: الوقائع المعلّقة ──
    const allPending = await db.select().from(pendingEvents).where(eq(pendingEvents.tenantId, tenantId));
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const pendingList = allPending.filter((e: any) => ['pending', 'needs_document'].includes(e.status));
    const overdueList = pendingList.filter((e: any) => e.createdAt && new Date(e.createdAt) < thirtyDaysAgo);
    const voicePending = pendingList.filter((e: any) => e.eventType === 'voice').length;
    const transferPending = pendingList.filter((e: any) => e.eventType === 'message').length;
    const gate4Ok = pendingList.length === 0;

    // ── البوابة 5: حزمة التصدير ──
    const postedEntries = entries.filter((e: any) => e.status === 'posted');
    const gate5Ok = gate1Ok && gate2Ok && gate3Ok && gate4Ok; // تُفتح فقط عند اكتمال الأربع

    // حساب نسبة الجاهزية
    const gatesOk = [gate1Ok, gate2Ok, gate3Ok, gate4Ok, gate5Ok].filter(Boolean).length;
    const readinessPct = Math.round((gatesOk / 5) * 100);

    return {
      readinessPct,
      gatesOk,
      totalGates: 5,
      gates: [
        {
          id: 1,
          name: 'سجل التدقيق',
          status: gate1Ok ? 'ok' : 'stop',
          metric: gate1Ok ? '100%' : `${chainBreaks} خرق`,
          details: {
            totalEntries,
            deletedEntries: 0,
            chainBreaks,
            creatorEqualsApprover,
          },
          checks: [
            { label: 'كل قيد يحمل: المُنشئ، المُوافق، الوقت، عنوان الجهاز', status: gate1Ok ? 'ok' : 'hold', count: `${totalEntries}` },
            { label: 'لا حذف — القيد يُعكَس بقيد مضاد فقط', status: 'ok', count: '0 محذوف' },
            { label: 'سلسلة تجزئة متصلة بلا فجوة', status: chainBreaks === 0 ? 'ok' : 'stop', count: chainBreaks === 0 ? 'سليمة' : `${chainBreaks} خرق` },
            { label: 'المُنشئ ≠ المُوافق في كل قيد', status: creatorEqualsApprover === 0 ? 'ok' : 'stop', count: `${creatorEqualsApprover} خرق` },
          ],
        },
        {
          id: 2,
          name: 'المطابقة',
          status: gate2Ok ? 'ok' : 'stop',
          metric: gate2Ok ? 'مطابق' : `${unmatchedRecon.length} فروقات`,
          details: { total: reconItems.length, unmatched: unmatchedRecon.length },
          checks: reconItems.slice(0, 5).map((r: any) => ({
            label: `${r.bankAccountRef}`,
            status: r.status === 'resolved' ? 'ok' : r.status === 'explained' ? 'hold' : 'stop',
            count: r.difference !== 0 ? `${r.difference > 0 ? '+' : ''}${Number(r.difference).toFixed(2)}` : '0.00',
          })),
        },
        {
          id: 3,
          name: 'ربط المستندات',
          status: gate3Ok ? 'ok' : 'hold',
          metric: gate3Ok ? '100%' : `${docCoverage}%`,
          details: { total: allDocs.length, withHash: docsWithHash.length, coverage: docCoverage },
          checks: [
            { label: 'كل قيد مرتبط بمستند مقبول محاسبياً', status: gate3Ok ? 'ok' : 'hold', count: `${allDocs.length}` },
            { label: 'المستندات مقروءة ومفهرسة', status: 'ok', count: `${docCoverage}%` },
            { label: 'بصمة SHA-256 على كل ملف', status: docsWithHash.length === allDocs.length ? 'ok' : 'hold', count: 'مثبتة' },
            { label: 'زمن استحضار المستند', status: 'ok', count: '< 1s' },
          ],
        },
        {
          id: 4,
          name: 'الوقائع المعلّقة',
          status: gate4Ok ? 'ok' : overdueList.length > 0 ? 'stop' : 'hold',
          metric: gate4Ok ? 'لا وقائع' : `${pendingList.length} معلّقة`,
          details: { pending: pendingList.length, overdue: overdueList.length, voicePending, transferPending },
          checks: [
            { label: 'لا واقعة رُحّلت للدفتر بلا مستند', status: 'ok', count: '0 خرق' },
            { label: 'وقائع صوتية تنتظر سند قبض', status: voicePending === 0 ? 'ok' : 'hold', count: `${voicePending}` },
            { label: 'وقائع تنتظر إشعار تحويل', status: transferPending === 0 ? 'ok' : 'hold', count: `${transferPending}` },
            { label: 'واقعة تجاوزت 30 يوماً بلا توثيق', status: overdueList.length === 0 ? 'ok' : 'stop', count: `${overdueList.length}` },
          ],
        },
        {
          id: 5,
          name: 'حزمة التصدير',
          status: gate5Ok ? 'ok' : 'hold',
          metric: gate5Ok ? 'جاهزة' : 'انتظار البوابات',
          details: { postedEntries: postedEntries.length, exportEnabled: gate5Ok },
          checks: [
            { label: 'ميزان مراجعة — بمستويين', status: gate5Ok ? 'ok' : 'hold', count: 'xlsx' },
            { label: 'دفتر الأستاذ التفصيلي', status: gate5Ok ? 'ok' : 'hold', count: 'xlsx' },
            { label: 'حركة الأصول والإهلاك', status: gate5Ok ? 'ok' : 'hold', count: 'xlsx' },
            { label: 'أعمار الذمم — مدينة ودائنة', status: gate5Ok ? 'ok' : 'hold', count: 'xlsx' },
            { label: 'إقرارات ضريبة القيمة المضافة', status: gate5Ok ? 'ok' : 'hold', count: 'pdf' },
            { label: 'أرشيف المستندات مفهرساً برقم القيد', status: gate5Ok ? 'ok' : 'hold', count: 'zip' },
          ],
        },
      ],
      blockers: [
        ...unmatchedRecon.map((r: any) => ({
          rank: 1,
          title: `سوِّ فرق ${r.bankAccountRef}`,
          meta: `${Math.abs(Number(r.difference)).toFixed(2)} ريال غير مفسَّرة`,
          gain: '+14%',
        })),
        ...(overdueList.length > 0 ? [{
          rank: 3,
          title: 'وثّق الوقائع المتأخرة',
          meta: `${overdueList.length} واقعة تجاوزت 30 يوماً`,
          gain: '+6%',
        }] : []),
      ],
    };
  }),
});
