CREATE TYPE "public"."user_role" AS ENUM('ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER');--> statement-breakpoint
CREATE TYPE "public"."order_event_type" AS ENUM('PLACED', 'PAYMENT_CONFIRMED', 'APPROVED', 'TRUCK_SCHEDULED', 'TRUCK_ARRIVED', 'LOADING_STARTED', 'LOADED', 'DISPATCHED', 'VISIT_CANCELLED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('PENDING_PAYMENT', 'PAID', 'APPROVED', 'SCHEDULED', 'FULFILLED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."visit_status" AS ENUM('SCHEDULED', 'ARRIVED', 'LOADING', 'LOADED', 'DISPATCHED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."movement_type" AS ENUM('OPENING', 'RECEIPT', 'LOADING', 'ADJUSTMENT', 'RECONCILIATION');--> statement-breakpoint
CREATE TYPE "public"."reconciliation_status" AS ENUM('OPEN', 'CLOSED');--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" NOT NULL,
	"customer_id" uuid,
	"is_demo" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email")),
	CONSTRAINT "users_customer_only_for_customer_role" CHECK (("users"."role" = 'CUSTOMER') = ("users"."customer_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "bays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bays_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "tanks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"product_id" uuid NOT NULL,
	"capacity_litres" integer NOT NULL,
	"tolerance_litres" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tanks_code_unique" UNIQUE("code"),
	CONSTRAINT "tanks_capacity_positive" CHECK ("tanks"."capacity_litres" > 0),
	CONSTRAINT "tanks_tolerance_not_negative" CHECK ("tanks"."tolerance_litres" >= 0)
);
--> statement-breakpoint
CREATE TABLE "trucks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration" text NOT NULL,
	"haulier" text NOT NULL,
	"capacity_litres" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trucks_registration_unique" UNIQUE("registration"),
	CONSTRAINT "trucks_capacity_positive" CHECK ("trucks"."capacity_litres" > 0)
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"order_id" uuid NOT NULL,
	"type" "order_event_type" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "orders_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 10001 CACHE 1),
	"reference" text GENERATED ALWAYS AS ('ORD-' || number::text) STORED NOT NULL,
	"customer_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"volume_litres" integer NOT NULL,
	"status" "order_status" DEFAULT 'PENDING_PAYMENT' NOT NULL,
	"placed_by" uuid NOT NULL,
	"paid_at" timestamp with time zone,
	"paid_by" uuid,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_volume_positive" CHECK ("orders"."volume_litres" > 0),
	CONSTRAINT "orders_paid_before_progress" CHECK ("orders"."status" in ('PENDING_PAYMENT', 'CANCELLED') or ("orders"."paid_at" is not null and "orders"."paid_by" is not null)),
	CONSTRAINT "orders_approved_before_scheduling" CHECK ("orders"."status" in ('PENDING_PAYMENT', 'PAID', 'CANCELLED') or ("orders"."approved_at" is not null and "orders"."approved_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "truck_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"truck_id" uuid NOT NULL,
	"bay_id" uuid NOT NULL,
	"tank_id" uuid NOT NULL,
	"slot_start" timestamp with time zone NOT NULL,
	"slot_end" timestamp with time zone NOT NULL,
	"status" "visit_status" DEFAULT 'SCHEDULED' NOT NULL,
	"loaded_litres" integer,
	"scheduled_by" uuid NOT NULL,
	"arrived_at" timestamp with time zone,
	"loading_started_at" timestamp with time zone,
	"loaded_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "truck_visits_slot_order" CHECK ("truck_visits"."slot_end" > "truck_visits"."slot_start"),
	CONSTRAINT "truck_visits_loaded_volume" CHECK (("truck_visits"."status" in ('LOADED', 'DISPATCHED')) = ("truck_visits"."loaded_litres" is not null) and coalesce("truck_visits"."loaded_litres", 1) > 0)
);
--> statement-breakpoint
CREATE TABLE "reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tank_id" uuid NOT NULL,
	"after_movement_id" bigint NOT NULL,
	"through_movement_id" bigint NOT NULL,
	"dipped_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dipped_by" uuid NOT NULL,
	"opening_litres" integer NOT NULL,
	"receipts_litres" integer NOT NULL,
	"loadings_litres" integer NOT NULL,
	"adjustments_litres" integer NOT NULL,
	"expected_litres" integer NOT NULL,
	"measured_litres" integer NOT NULL,
	"variance_litres" integer NOT NULL,
	"tolerance_litres" integer NOT NULL,
	"flagged" boolean GENERATED ALWAYS AS (abs(variance_litres) > tolerance_litres) STORED NOT NULL,
	"status" "reconciliation_status" NOT NULL,
	"reason" text,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	CONSTRAINT "reconciliations_expected_formula" CHECK ("reconciliations"."expected_litres" = "reconciliations"."opening_litres" + "reconciliations"."receipts_litres" - "reconciliations"."loadings_litres" + "reconciliations"."adjustments_litres"),
	CONSTRAINT "reconciliations_variance_formula" CHECK ("reconciliations"."variance_litres" = "reconciliations"."measured_litres" - "reconciliations"."expected_litres"),
	CONSTRAINT "reconciliations_not_negative" CHECK ("reconciliations"."measured_litres" >= 0 and "reconciliations"."receipts_litres" >= 0 and "reconciliations"."loadings_litres" >= 0 and "reconciliations"."tolerance_litres" >= 0),
	CONSTRAINT "reconciliations_period_order" CHECK ("reconciliations"."through_movement_id" >= "reconciliations"."after_movement_id"),
	CONSTRAINT "reconciliations_closed_has_time" CHECK (("reconciliations"."status" = 'CLOSED') = ("reconciliations"."closed_at" is not null)),
	CONSTRAINT "reconciliations_flagged_needs_reason" CHECK ("reconciliations"."status" = 'OPEN' or abs("reconciliations"."variance_litres") <= "reconciliations"."tolerance_litres" or (length(trim(coalesce("reconciliations"."reason", ''))) > 0 and "reconciliations"."closed_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stock_movements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tank_id" uuid NOT NULL,
	"type" "movement_type" NOT NULL,
	"litres" integer NOT NULL,
	"visit_id" uuid,
	"reconciliation_id" uuid,
	"reference" text,
	"reason" text,
	"recorded_by" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_sign" CHECK (case "stock_movements"."type" when 'LOADING' then "stock_movements"."litres" < 0 when 'OPENING' then "stock_movements"."litres" >= 0 when 'RECEIPT' then "stock_movements"."litres" > 0 else "stock_movements"."litres" <> 0 end),
	CONSTRAINT "stock_movements_source" CHECK (("stock_movements"."type" = 'LOADING') = ("stock_movements"."visit_id" is not null) and ("stock_movements"."type" = 'RECONCILIATION') = ("stock_movements"."reconciliation_id" is not null)),
	CONSTRAINT "stock_movements_adjustment_reason" CHECK ("stock_movements"."type" <> 'ADJUSTMENT' or length(trim(coalesce("stock_movements"."reason", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tanks" ADD CONSTRAINT "tanks_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_placed_by_users_id_fk" FOREIGN KEY ("placed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_truck_id_trucks_id_fk" FOREIGN KEY ("truck_id") REFERENCES "public"."trucks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_bay_id_bays_id_fk" FOREIGN KEY ("bay_id") REFERENCES "public"."bays"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_tank_id_tanks_id_fk" FOREIGN KEY ("tank_id") REFERENCES "public"."tanks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_visits" ADD CONSTRAINT "truck_visits_scheduled_by_users_id_fk" FOREIGN KEY ("scheduled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_tank_id_tanks_id_fk" FOREIGN KEY ("tank_id") REFERENCES "public"."tanks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_dipped_by_users_id_fk" FOREIGN KEY ("dipped_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_tank_id_tanks_id_fk" FOREIGN KEY ("tank_id") REFERENCES "public"."tanks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_visit_id_truck_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."truck_visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reconciliation_id_reconciliations_id_fk" FOREIGN KEY ("reconciliation_id") REFERENCES "public"."reconciliations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","id");--> statement-breakpoint
CREATE INDEX "orders_customer_idx" ON "orders" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "truck_visits_one_active_per_order" ON "truck_visits" USING btree ("order_id") WHERE "truck_visits"."status" <> 'CANCELLED';--> statement-breakpoint
CREATE UNIQUE INDEX "truck_visits_one_loading_per_bay" ON "truck_visits" USING btree ("bay_id") WHERE "truck_visits"."status" in ('LOADING', 'LOADED');--> statement-breakpoint
CREATE INDEX "truck_visits_slot_idx" ON "truck_visits" USING btree ("slot_start");--> statement-breakpoint
CREATE INDEX "reconciliations_tank_idx" ON "reconciliations" USING btree ("tank_id","dipped_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_one_loading_per_visit" ON "stock_movements" USING btree ("visit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_one_correction_per_reconciliation" ON "stock_movements" USING btree ("reconciliation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_one_opening_per_tank" ON "stock_movements" USING btree ("tank_id") WHERE "stock_movements"."type" = 'OPENING';--> statement-breakpoint
CREATE INDEX "stock_movements_tank_idx" ON "stock_movements" USING btree ("tank_id","id");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id","id");--> statement-breakpoint
CREATE INDEX "audit_log_occurred_idx" ON "audit_log" USING btree ("occurred_at");