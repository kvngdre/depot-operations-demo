-- Rules that Drizzle's schema files cannot express. See docs/adr/0007.

-- 1. Earlier movements were typed in when they happened. The append-only trigger has to step aside
--    for this one statement.
ALTER TABLE "stock_movements" DISABLE TRIGGER stock_movements_append_only;--> statement-breakpoint
UPDATE "stock_movements" SET "entered_at" = "occurred_at";--> statement-breakpoint
ALTER TABLE "stock_movements" ENABLE TRIGGER stock_movements_append_only;--> statement-breakpoint
UPDATE "reconciliations" SET "recorded_at" = "dipped_at";--> statement-breakpoint

-- 2. A period's figures never change, for any role. Its status may only move forward:
--    OPEN to CLOSED, or either of them to REPLACED.
CREATE FUNCTION protect_reconciliation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  -- "flagged" is calculated after this trigger runs, so it cannot be compared here.
  closing text[] := ARRAY['status', 'reason', 'closed_at', 'closed_by', 'flagged'];
  allowed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'reconciliations cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF to_jsonb(NEW) - closing IS DISTINCT FROM to_jsonb(OLD) - closing THEN
    RAISE EXCEPTION 'the figures of a period cannot change' USING ERRCODE = 'restrict_violation';
  END IF;

  allowed := CASE NEW.status::text
    WHEN 'CLOSED' THEN OLD.status::text = 'OPEN'
    WHEN 'REPLACED' THEN OLD.status::text IN ('OPEN', 'CLOSED')
      AND (NEW.reason, NEW.closed_at, NEW.closed_by)
        IS NOT DISTINCT FROM (OLD.reason, OLD.closed_at, OLD.closed_by)
    ELSE false
  END;
  IF NOT allowed THEN
    RAISE EXCEPTION 'a % period cannot become %', OLD.status, NEW.status
      USING ERRCODE = 'restrict_violation';
  END IF;

  -- Nobody approves a period they took a reading for, including a reading that was later replaced.
  IF NEW.status::text = 'CLOSED' AND EXISTS (
    WITH RECURSIVE readings AS (
      SELECT r.id, r.replaces_id, r.dipped_by FROM reconciliations r WHERE r.id = NEW.id
      UNION
      SELECT r.id, r.replaces_id, r.dipped_by
      FROM reconciliations r JOIN readings ON r.id = readings.replaces_id
    )
    SELECT 1 FROM readings WHERE dipped_by = NEW.closed_by
  ) THEN
    RAISE EXCEPTION 'a dip cannot be closed by a person who recorded it'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER reconciliations_protected BEFORE UPDATE OR DELETE ON "reconciliations"
  FOR EACH ROW EXECUTE FUNCTION protect_reconciliation();--> statement-breakpoint

-- 3. A reversal cancels a movement exactly, in the same tank.
CREATE FUNCTION check_reversal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM stock_movements m
    WHERE m.id = NEW.relates_to_id AND m.tank_id = NEW.tank_id AND m.litres = -NEW.litres
  ) THEN
    RAISE EXCEPTION 'a reversal must cancel a movement exactly'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER stock_movements_reversal BEFORE INSERT ON "stock_movements"
  FOR EACH ROW WHEN (NEW.type::text = 'REVERSAL') EXECUTE FUNCTION check_reversal();
