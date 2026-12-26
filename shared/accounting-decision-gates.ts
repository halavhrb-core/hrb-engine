export type AccountingDecisionStage =
  | 'unverified_input'
  | 'validated_draft'
  | 'independent_approval'
  | 'posted_ledger';

/**
 * A financial decision is intentionally directional: no unverified import,
 * AI suggestion, or user input can be treated as a ledger fact.
 *
 * This contract is used by the canonical accounting UI and router tests. The
 * database remains authoritative: journal entries are created only as drafts,
 * require an independent approver, and must satisfy the router's posting
 * guards before they are reflected by the ledger.
 */
export const ACCOUNTING_DECISION_GATES: ReadonlyArray<{
  stage: AccountingDecisionStage;
  title: string;
  description: string;
  evidence: string;
}> = [
  {
    stage: 'unverified_input',
    title: 'مدخل غير متحقق',
    description: 'ملف أو اقتراح ذكاء اصطناعي أو إدخال يدوي؛ لا ينشئ قيداً ولا يغير رصيداً.',
    evidence: 'مصدر مسجل، نوع ملف مسموح، وحدود حجم وصيغة صالحة.',
  },
  {
    stage: 'validated_draft',
    title: 'مسودة متوازنة',
    description: 'يُتحقق من الحسابات داخل المؤسسة ومن تساوي المدين والدائن قبل حفظ المسودة.',
    evidence: 'حسابات فعالة تابعة للمستأجر وقيد مزدوج متوازن.',
  },
  {
    stage: 'independent_approval',
    title: 'اعتماد مستقل',
    description: 'لا يعتمد منشئ القيد قيده بنفسه؛ يبقى القيد غير مؤثر حتى اعتماد مستخدم آخر.',
    evidence: 'هوية معتمد مختلفة، أثر اعتماد، ونطاق مستأجر مطابق.',
  },
  {
    stage: 'posted_ledger',
    title: 'ترحيل إلى الدفتر',
    description: 'القيود المعتمدة فقط تظهر في دفتر الأستاذ والتقارير المالية.',
    evidence: 'حالة posted وإيصال ترحيل مقيّد بالمستأجر.',
  },
] as const;

export function isStrongAccountingDecision(
  status: string | null | undefined,
  approvedBy?: string | null,
  createdBy?: string | null,
): boolean {
  if (status !== 'posted' || !approvedBy) return false;
  if (createdBy && createdBy === approvedBy) return false;
  return true;
}
