import { describe, expect, it } from 'vitest';
import { ACCOUNTING_DECISION_GATES, isStrongAccountingDecision } from './accounting-decision-gates';

describe('accounting decision gates', () => {
  it('keeps the canonical decision path ordered from unverified input to posted ledger', () => {
    expect(ACCOUNTING_DECISION_GATES.map(gate => gate.stage)).toEqual([
      'unverified_input',
      'validated_draft',
      'independent_approval',
      'posted_ledger',
    ]);
  });

  it('does not treat unverified, draft, or approval-only states as a strong accounting decision', () => {
    expect(isStrongAccountingDecision('draft')).toBe(false);
    expect(isStrongAccountingDecision('draft', 'reviewer@hrb.local')).toBe(false);
    expect(isStrongAccountingDecision('posted')).toBe(false);
    expect(isStrongAccountingDecision('posted', 'reviewer@hrb.local')).toBe(true);
    expect(isStrongAccountingDecision('posted', 'author@hrb.local', 'author@hrb.local')).toBe(false);
    expect(isStrongAccountingDecision('posted', 'reviewer@hrb.local', 'author@hrb.local')).toBe(true);
  });
});
