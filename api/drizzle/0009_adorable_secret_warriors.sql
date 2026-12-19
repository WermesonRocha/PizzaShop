-- Risco operacional: ADD COLUMN ... DEFAULT em tabela grande pode causar lock/rewrite.
-- No PostgreSQL 11+ o default é aplicado de forma "fast" (sem rewrite), mas o ACCESS EXCLUSIVE
-- lock ainda bloqueia leituras/escritas durante a migração; revisar em produção.
DO $$ BEGIN
 CREATE TYPE "evaluation_status" AS ENUM('published', 'hidden');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "response" text;--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "responded_at" timestamp;--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "status" "evaluation_status" DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_featured_requires_published" CHECK ("status" = 'published' OR "featured" = false);
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
