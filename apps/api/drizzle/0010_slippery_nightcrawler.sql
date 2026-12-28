CREATE TYPE "public"."calendar_provider" AS ENUM('google_calendar');--> statement-breakpoint
CREATE TABLE "tenant_calendar_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" "calendar_provider" DEFAULT 'google_calendar' NOT NULL,
	"calendar_id" text DEFAULT 'primary' NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"token_expires_at" timestamp with time zone,
	"watch_channel_id" text,
	"watch_resource_id" text,
	"watch_token" text,
	"watch_expiration" timestamp with time zone,
	"sync_token" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_calendar_connections" ADD CONSTRAINT "tenant_calendar_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_calendar_connections_tenant_active_idx" ON "tenant_calendar_connections" USING btree ("tenant_id","is_active");--> statement-breakpoint
CREATE INDEX "tenant_calendar_connections_watch_expiration_idx" ON "tenant_calendar_connections" USING btree ("watch_expiration");