-- Risco operacional: ADD COLUMN ... DEFAULT em tabela grande pode causar lock/rewrite.
-- No PostgreSQL 11+ o default é aplicado de forma "fast" (sem rewrite), mas o ACCESS EXCLUSIVE
-- lock ainda bloqueia leituras/escritas durante a migração; revisar em produção.
CREATE TABLE IF NOT EXISTS "delivery_locations" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"accuracy" double precision,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "tracking_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_address" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_latitude" double precision;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_longitude" double precision;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "assigned_delivery_person_id" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_locations_order_id_recorded_at_idx" ON "delivery_locations" ("order_id","recorded_at");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "orders" ADD CONSTRAINT "orders_assigned_delivery_person_id_users_id_fk" FOREIGN KEY ("assigned_delivery_person_id") REFERENCES "users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "delivery_locations" ADD CONSTRAINT "delivery_locations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
