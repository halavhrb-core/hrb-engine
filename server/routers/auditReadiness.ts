import { eq, sql } from "drizzle-orm";
import {
  auditTrail,
  documents,
  journalEntries,
  pendingEvents,
  reconciliationItems,
} from "../../drizzle/schema";
import { enterpriseProcedure, router } from "../_core/trpc";
import { computeAuditHash } from "../auth/auditRecorder";
import { requireDb, resolveTenantId } from "./_helpers";

const auditReadinessProcedure = enterpriseProcedure("accounting", "accounting");

export const auditReadinessRouter = router({
  /**
   * Evidence-based external-audit readiness.
   *
   * A gate can be OK only when the system can prove it from persisted evidence.
   * Empty tables are not converted to 100%, storage keys are not treated as file
   * hashes, and export formats are not advertised until an exporter exists.
   */
  getGates: auditReadinessProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const db = await requireDb();

    const [allLogs, entries, reconItems, allDocs, allPending, appendOnlyResult] = await Promise.all([
      db.select().from(auditTrail).where(eq(auditTrail.tenantId, tenantId)),
      db.select().from(journalEntries).where(eq(journalEntries.tenantId, tenantId)),
      db.select().from(reconciliationItems).where(eq(reconciliationItems.tenantId, tenantId)),
      db.select().from(documents).where(eq(documents.tenantId, tenantId)),
      db.select().from(pendingEvents).where(eq(pendingEvents.tenantId, tenantId)),
      db.execute(sql`
        SELECT EXISTS (
          SELECT 1
          FROM pg_trigger
          WHERE tgname = 'audit_trail_append_only_guard'
            AND tgrelid = 'audit_trail'::regclass
            AND NOT tgisinternal
        ) AS enforced
      `),
    ]);

    // Gate 1 — tamper-evident audit evidence and segregation of duties.
    const orderedLogs = [...allLogs].sort((a, b) => Number(a.id) - Number(b.id));
    let prevHash = "0".repeat(64);
    let chainBreaks = 0;
    let missingHashes = 0;
    for (const log of orderedLogs) {
      if (!log.hashChain) {
        missingHashes += 1;
        chainBreaks += 1;
        continue;
      }
      const expected = computeAuditHash(prevHash, {
        action: log.action,
        entityType: log.entityType ?? null,
        entityId: log.entityId ?? null,
        userId: log.actorId ?? null,
      });
      if (log.hashChain !== expected) chainBreaks += 1;
      prevHash = log.hashChain;
    }
    const creatorEqualsApprover = entries.filter(entry =>
      entry.createdBy && entry.approvedBy && entry.createdBy === entry.approvedBy,
    ).length;
    const appendOnlyEnforced = Boolean(
      (appendOnlyResult.rows[0] as { enforced?: unknown } | undefined)?.enforced,
    );
    const auditEvidencePresent = orderedLogs.length > 0;
    const gate1Ok = auditEvidencePresent
      && appendOnlyEnforced
      && missingHashes === 0
      && chainBreaks === 0
      && creatorEqualsApprover === 0;
    const gate1Status = chainBreaks > 0 || creatorEqualsApprover > 0
      ? "stop"
      : gate1Ok
        ? "ok"
        : "hold";

    // Gate 2 — a completed reconciliation record must exist; absence is unknown,
    // not a synthetic match.
    const unmatchedRecon = reconItems.filter(item => item.status === "unmatched");
    const reconciliationEvidencePresent = reconItems.length > 0;
    const gate2Ok = reconciliationEvidencePresent && unmatchedRecon.length === 0;

    // Gate 3 — cryptographic document evidence. A storage location proves where
    // a file is stored, not what bytes were stored there, so storageKey alone is
    // deliberately excluded from coverage.
    const docsWithCryptographicHash = allDocs.filter(doc => {
      const value = doc as typeof doc & { sha256Hash?: unknown; fileHash?: unknown };
      return Boolean(value.sha256Hash || value.fileHash);
    });
    const documentEvidencePresent = allDocs.length > 0;
    const docCoverage = documentEvidencePresent
      ? Math.round((docsWithCryptographicHash.length / allDocs.length) * 100)
      : 0;
    const gate3Ok = documentEvidencePresent && docCoverage === 100;

    // Gate 4 — pending operational evidence can be evaluated from the persisted
    // event queue itself. No fabricated statement about ledger/document linkage
    // is made here because this router does not yet hold that relation.
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const pendingList = allPending.filter(event => ["pending", "needs_document"].includes(event.status));
    const overdueList = pendingList.filter(event =>
      event.createdAt && new Date(event.createdAt) < thirtyDaysAgo,
    );
    const voicePending = pendingList.filter(event => event.eventType === "voice").length;
    const transferPending = pendingList.filter(event => event.eventType === "message").length;
    const gate4Ok = pendingList.length === 0;

    // Gate 5 — no audit-package generator is registered in this release. Keeping
    // this gate closed prevents a 100% badge or download button for files that do
    // not exist.
    const exportImplemented = false;
    const gate5Ok = false;
    const postedEntries = entries.filter(entry => entry.status === "posted");

    const gateResults = [gate1Ok, gate2Ok, gate3Ok, gate4Ok, gate5Ok];
    const gatesOk = gateResults.filter(Boolean).length;
    const readinessPct = Math.round((gatesOk / gateResults.length) * 100);

    const blockers: Array<{ rank: number; title: string; meta: string; gain: string }> = [];
    if (!gate1Ok) {
      blockers.push({
        rank: 1,
        title: "أكمل دليل سجل التدقيق",
        meta: chainBreaks > 0
          ? `${chainBreaks} فجوة/خرق في السلسلة (${missingHashes} بلا بصمة)`
          : !appendOnlyEnforced
            ? "حماية append-only غير مثبتة في قاعدة البيانات"
            : "لا توجد أحداث تدقيق قابلة للتحقق بعد",
        gain: "+20%",
      });
    }
    if (!gate2Ok) {
      blockers.push({
        rank: 2,
        title: "أكمل المطابقة",
        meta: reconciliationEvidencePresent
          ? `${unmatchedRecon.length} فروقات غير مسوّاة`
          : "لا توجد نتيجة مطابقة مثبتة لهذا المستأجر",
        gain: "+20%",
      });
    }
    if (!gate3Ok) {
      blockers.push({
        rank: 3,
        title: "أكمل بصمات المستندات",
        meta: documentEvidencePresent
          ? `${docsWithCryptographicHash.length}/${allDocs.length} مستندات ببصمة مشفرة (${docCoverage}%)`
          : "لا توجد مستندات تدقيق مثبتة بعد",
        gain: "+20%",
      });
    }
    if (!gate4Ok) {
      blockers.push({
        rank: 4,
        title: "صفّر الوقائع المعلّقة",
        meta: `${pendingList.length} معلّقة؛ ${overdueList.length} تجاوزت 30 يومًا`,
        gain: "+20%",
      });
    }
    if (!gate5Ok) {
      blockers.push({
        rank: 5,
        title: "اربط مولّد حزمة المراجعة",
        meta: "لا يوجد مولّد XLSX/PDF/ZIP تشغيلي مثبت في هذا الإصدار",
        gain: "+20%",
      });
    }

    return {
      readinessPct,
      gatesOk,
      totalGates: 5,
      exportImplemented,
      gates: [
        {
          id: 1,
          name: "سجل التدقيق",
          status: gate1Status,
          metric: gate1Ok ? "سلسلة سليمة" : `${chainBreaks} فجوة/خرق`,
          details: {
            totalEntries: orderedLogs.length,
            chainBreaks,
            missingHashes,
            creatorEqualsApprover,
            appendOnlyEnforced,
          },
          checks: [
            {
              label: "أحداث تدقيق قابلة للتحقق",
              status: auditEvidencePresent ? "ok" : "hold",
              count: `${orderedLogs.length}`,
            },
            {
              label: "حماية منع التعديل والحذف على مستوى PostgreSQL",
              status: appendOnlyEnforced ? "ok" : "hold",
              count: appendOnlyEnforced ? "ENFORCED" : "غير مثبتة",
            },
            {
              label: "سلسلة SHA-256 بلا فجوات",
              status: chainBreaks === 0 && missingHashes === 0 ? "ok" : "stop",
              count: `${chainBreaks} خرق · ${missingHashes} مفقودة`,
            },
            {
              label: "فصل المنشئ عن المعتمد في القيود",
              status: creatorEqualsApprover === 0 ? "ok" : "stop",
              count: `${creatorEqualsApprover} خرق`,
            },
          ],
        },
        {
          id: 2,
          name: "المطابقة",
          status: gate2Ok ? "ok" : unmatchedRecon.length > 0 ? "stop" : "hold",
          metric: gate2Ok
            ? `${reconItems.length} نتيجة بلا فروقات مفتوحة`
            : reconciliationEvidencePresent
              ? `${unmatchedRecon.length} فروقات`
              : "لا دليل مطابقة",
          details: { total: reconItems.length, unmatched: unmatchedRecon.length },
          checks: reconciliationEvidencePresent
            ? reconItems.slice(0, 5).map(item => ({
                label: String(item.bankAccountRef ?? "مطابقة"),
                status: item.status === "resolved" ? "ok" : item.status === "explained" ? "hold" : "stop",
                count: Number(item.difference ?? 0) === 0
                  ? "0.00"
                  : `${Number(item.difference) > 0 ? "+" : ""}${Number(item.difference).toFixed(2)}`,
              }))
            : [{ label: "نتيجة مطابقة محفوظة", status: "hold", count: "0" }],
        },
        {
          id: 3,
          name: "بصمة المستندات",
          status: gate3Ok ? "ok" : "hold",
          metric: documentEvidencePresent ? `${docCoverage}%` : "لا دليل مستندات",
          details: {
            total: allDocs.length,
            withCryptographicHash: docsWithCryptographicHash.length,
            coverage: docCoverage,
          },
          checks: [
            {
              label: "المستندات المسجلة",
              status: documentEvidencePresent ? "ok" : "hold",
              count: `${allDocs.length}`,
            },
            {
              label: "بصمة مشفرة لكل ملف",
              status: gate3Ok ? "ok" : "hold",
              count: `${docsWithCryptographicHash.length}/${allDocs.length}`,
            },
            {
              label: "زمن استحضار المستند",
              status: "hold",
              count: "غير مقاس في هذه البوابة",
            },
          ],
        },
        {
          id: 4,
          name: "الوقائع المعلّقة",
          status: gate4Ok ? "ok" : overdueList.length > 0 ? "stop" : "hold",
          metric: gate4Ok ? "0 معلّقة" : `${pendingList.length} معلّقة`,
          details: { pending: pendingList.length, overdue: overdueList.length, voicePending, transferPending },
          checks: [
            {
              label: "وقائع تنتظر توثيقًا",
              status: pendingList.length === 0 ? "ok" : "hold",
              count: `${pendingList.length}`,
            },
            {
              label: "وقائع صوتية تنتظر سندًا",
              status: voicePending === 0 ? "ok" : "hold",
              count: `${voicePending}`,
            },
            {
              label: "وقائع تنتظر إشعار تحويل",
              status: transferPending === 0 ? "ok" : "hold",
              count: `${transferPending}`,
            },
            {
              label: "تجاوز 30 يومًا بلا توثيق",
              status: overdueList.length === 0 ? "ok" : "stop",
              count: `${overdueList.length}`,
            },
          ],
        },
        {
          id: 5,
          name: "حزمة التصدير",
          status: "hold",
          metric: "غير موصولة تشغيليًا",
          details: { postedEntries: postedEntries.length, exportEnabled: false, exportImplemented },
          checks: [
            { label: "مولّد XLSX", status: "hold", count: "غير مثبت" },
            { label: "مولّد PDF", status: "hold", count: "غير مثبت" },
            { label: "أرشيف ZIP مفهرس", status: "hold", count: "غير مثبت" },
          ],
        },
      ],
      blockers,
    };
  }),
});
