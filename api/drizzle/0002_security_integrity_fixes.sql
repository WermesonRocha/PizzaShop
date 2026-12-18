-- Irreversível: remove avaliações com restaurant_id inválido e converte pedidos 'approved' em 'processing'.
-- Faça backup antes de aplicar em produção.
DELETE FROM "evaluations" AS "e"
WHERE NOT EXISTS (SELECT 1 FROM "restaurants" AS "r" WHERE "r"."id" = "e"."restaurant_id");
--> statement-breakpoint
ALTER TABLE "evaluations" DROP CONSTRAINT IF EXISTS "evaluations_restaurant_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "evaluations"
  ADD CONSTRAINT "evaluations_restaurant_id_restaurants_id_fk"
  FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "orders" SET "status" = 'processing' WHERE "status" = 'approved';
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;
--> statement-breakpoint
CREATE TYPE "order_status_new" AS ENUM ('pending', 'canceled', 'processing', 'delivering', 'delivered');
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "order_status_new" USING "status"::text::"order_status_new";
--> statement-breakpoint
DROP TYPE "order_status";
--> statement-breakpoint
ALTER TYPE "order_status_new" RENAME TO "order_status";
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending';
