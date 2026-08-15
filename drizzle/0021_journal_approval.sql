-- 0021: approved_by / approved_at on journal_entries.
--
-- auditReadiness gate 1 checks segregation of duties: createdBy && approvedBy &&
-- createdBy === approvedBy. journal_entries had created_by and no approved_by, so the
-- conjunction was always false and the gate reported "0 violations" — green not because
-- duties were segregated but because there was no approver field for a violation to exist
-- in. A control that cannot fail is not a control, and an audit report that certifies it
-- is worse than no report.
-- created_by is varchar and holds an email or openId, not a numeric user id — see
-- accounting.ts: `ctx.user.email ?? ctx.user.openId ?? 'unknown'`. approved_by matches
-- that type so the two are directly comparable; a numeric approver could never be
-- compared against a textual creator, and the segregation check would silently pass.
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS approved_by varchar(255);
ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS approved_at timestamptz;

COMMENT ON COLUMN journal_entries.approved_by IS
  'User who approved the entry for posting. Must differ from created_by: whoever writes an entry may not be the one who sanctions it. Read by auditReadiness gate 1.';

-- Enforced in the database, not only in the audit report. The report tells you a breach
-- happened; the constraint stops it. Both are wanted, but only one prevents the loss.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'journal_entries_creator_not_approver'
  ) THEN
    ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_creator_not_approver
      CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by);
  END IF;
END $$;

-- A posted entry must name its approver. Posting is the act that makes an entry count;
-- allowing it without an approver would route around the control rather than breach it.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'journal_entries_posted_requires_approval'
  ) THEN
    ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_posted_requires_approval
      CHECK (status <> 'posted' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL));
  END IF;
END $$;
