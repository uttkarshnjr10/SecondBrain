ALTER TABLE "users" ADD COLUMN "broker_type" varchar(20);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "broker_connected_at" timestamp with time zone;