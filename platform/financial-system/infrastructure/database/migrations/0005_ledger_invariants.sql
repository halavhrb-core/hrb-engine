BEGIN;
CREATE FUNCTION app.assert_entry_balanced(target_tenant uuid, target_entry uuid)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT count(*) FROM journal_lines WHERE tenant_id = target_tenant AND entry_id = target_entry) < 2
  THEN RAISE EXCEPTION 'journal entry requires at least two lines'; END IF;
  IF EXISTS (
    SELECT 1 FROM journal_lines WHERE tenant_id = target_tenant AND entry_id = target_entry
    GROUP BY currency HAVING sum(debit_minor) <> sum(credit_minor)
  ) THEN RAISE EXCEPTION 'journal entry is not balanced'; END IF;
END $$;
CREATE FUNCTION app.validate_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE period_status text;
BEGIN
  IF NEW.status = 'posted' AND OLD.status <> 'posted' THEN
    SELECT status INTO period_status FROM accounting_periods WHERE id = NEW.period_id AND tenant_id = NEW.tenant_id;
    IF period_status <> 'open' THEN RAISE EXCEPTION 'accounting period is closed'; END IF;
    PERFORM app.assert_entry_balanced(NEW.tenant_id, NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_posting BEFORE UPDATE OF status ON journal_entries
FOR EACH ROW EXECUTE FUNCTION app.validate_posting();
COMMIT;
