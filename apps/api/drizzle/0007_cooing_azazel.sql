CREATE TYPE "public"."catalog_item_kind" AS ENUM('service', 'product');--> statement-breakpoint
CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" "catalog_item_kind" DEFAULT 'service' NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"duration_minutes" integer,
	"price_cents" integer,
	"currency" text DEFAULT 'ZAR' NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_items_tenant_active_idx" ON "catalog_items" USING btree ("tenant_id","is_active");--> statement-breakpoint
CREATE INDEX "catalog_items_tenant_name_idx" ON "catalog_items" USING btree ("tenant_id","name");