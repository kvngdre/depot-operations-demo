-- Rules that Drizzle's schema files cannot express. See docs/adr/0004.

-- 1. Bookings cannot overlap. Slots are half-open, so 09:00-10:00 and 10:00-11:00 do not clash.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_bay_no_overlap"
  EXCLUDE USING gist ("bay_id" WITH =, tstzrange("slot_start", "slot_end") WITH &&)
  WHERE ("status" <> 'CANCELLED');--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_truck_no_overlap"
  EXCLUDE USING gist ("truck_id" WITH =, tstzrange("slot_start", "slot_end") WITH &&)
  WHERE ("status" <> 'CANCELLED');--> statement-breakpoint

-- 2. History is append-only for every role, including the table owner.
CREATE FUNCTION reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();--> statement-breakpoint
CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();--> statement-breakpoint
CREATE TRIGGER order_events_append_only BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();--> statement-breakpoint

-- 3. The API's role gets only what it needs. It has no TRUNCATE anywhere, so only the owner can
--    reset demo data. The migration command creates this role before running migrations.
GRANT USAGE ON SCHEMA public TO depot_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "audit_log", "stock_movements", "order_events" TO depot_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "customers", "users", "products", "tanks", "bays", "trucks", "orders", "truck_visits" TO depot_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "sessions" TO depot_app;--> statement-breakpoint
-- A reconciliation can be closed, but its measured and calculated figures cannot be changed.
GRANT SELECT, INSERT, UPDATE ("status", "reason", "closed_at", "closed_by") ON "reconciliations" TO depot_app;
