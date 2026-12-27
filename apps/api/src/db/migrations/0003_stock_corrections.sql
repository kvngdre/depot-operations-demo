ALTER TYPE "public"."movement_type" ADD VALUE 'REVERSAL';--> statement-breakpoint
ALTER TYPE "public"."movement_type" ADD VALUE 'OFFSET';--> statement-breakpoint
ALTER TYPE "public"."reconciliation_status" ADD VALUE 'REPLACED';--> statement-breakpoint
ALTER TABLE "reconciliations" DROP CONSTRAINT "reconciliations_closed_has_time";--> statement-breakpoint
ALTER TABLE "reconciliations" DROP CONSTRAINT "reconciliations_flagged_needs_reason";--> statement-breakpoint
ALTER TABLE "reconciliations" ADD COLUMN "recorded_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD COLUMN "replaces_id" uuid;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD COLUMN "replacement_reason" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "relates_to_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "counted_by_dip_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "entered_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_replaces_id_reconciliations_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."reconciliations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_relates_to_id_stock_movements_id_fk" FOREIGN KEY ("relates_to_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_counted_by_dip_id_reconciliations_id_fk" FOREIGN KEY ("counted_by_dip_id") REFERENCES "public"."reconciliations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliations_replaced_once" ON "reconciliations" USING btree ("replaces_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_related_once" ON "stock_movements" USING btree ("relates_to_id","type");--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_not_closed_by_dipper" CHECK ("reconciliations"."closed_by" <> "reconciliations"."dipped_by");--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_replacement" CHECK (("reconciliations"."replaces_id" is not null) = (length(trim(coalesce("reconciliations"."replacement_reason", ''))) > 0) and ("reconciliations"."replaces_id" is null or "reconciliations"."status"::text <> 'CLOSED' or "reconciliations"."closed_by" is not null));--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_not_in_future" CHECK ("reconciliations"."dipped_at" <= "reconciliations"."recorded_at");--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_closed_has_time" CHECK (case "reconciliations"."status"::text when 'OPEN' then "reconciliations"."closed_at" is null when 'CLOSED' then "reconciliations"."closed_at" is not null else true end);--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_flagged_needs_reason" CHECK ("reconciliations"."status"::text <> 'CLOSED' or abs("reconciliations"."variance_litres") <= "reconciliations"."tolerance_litres" or (length(trim(coalesce("reconciliations"."reason", ''))) > 0 and "reconciliations"."closed_by" is not null));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_not_in_future" CHECK ("stock_movements"."occurred_at" <= "stock_movements"."entered_at");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_related" CHECK (("stock_movements"."type"::text not in ('REVERSAL', 'OFFSET') or "stock_movements"."relates_to_id" is not null) and ("stock_movements"."type"::text <> 'OFFSET' or "stock_movements"."counted_by_dip_id" is not null));