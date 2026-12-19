-- Risco operacional: ADD COLUMN ... DEFAULT em tabela grande pode causar lock/rewrite.
-- No PostgreSQL 11+ o default é aplicado de forma "fast" (sem rewrite), mas o ACCESS EXCLUSIVE
-- lock ainda bloqueia leituras/escritas durante a migração; revisar em produção.
ALTER TABLE "restaurants" ADD COLUMN "scheduling_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "scheduling_capacity_per_window" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_restaurant_id_scheduled_at_idx" ON "orders" ("restaurant_id","scheduled_at");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_scheduling_capacity_per_window_check" CHECK ("scheduling_capacity_per_window" BETWEEN 1 AND 100);
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
