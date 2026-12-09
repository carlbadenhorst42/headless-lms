CREATE TABLE "assignment_attempts" (
	"org_id" text NOT NULL,
	"activity_id" text NOT NULL,
	"org_user_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"assignment" jsonb NOT NULL,
	"request_id" text,
	"submitted_at" timestamp with time zone,
	"text" text NOT NULL,
	"grade" jsonb,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "assignment_attempts_org_id_activity_id_org_user_id_attempt_pk" PRIMARY KEY("org_id","activity_id","org_user_id","attempt")
);
--> statement-breakpoint
CREATE TABLE "assignment_files" (
	"org_id" text NOT NULL,
	"activity_id" text NOT NULL,
	"org_user_id" text NOT NULL,
	"attempt" integer NOT NULL,
	"asset_id" text NOT NULL,
	CONSTRAINT "assignment_files_org_id_activity_id_org_user_id_attempt_asset_id_pk" PRIMARY KEY("org_id","activity_id","org_user_id","attempt","asset_id")
);
--> statement-breakpoint
ALTER TABLE "assignment_attempts" ADD CONSTRAINT "assignment_attempts_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_attempts" ADD CONSTRAINT "assignment_attempts_org_id_org_user_id_org_users_org_id_id_fk" FOREIGN KEY ("org_id","org_user_id") REFERENCES "public"."org_users"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_files" ADD CONSTRAINT "assignment_files_attempt_fk" FOREIGN KEY ("org_id","activity_id","org_user_id","attempt") REFERENCES "public"."assignment_attempts"("org_id","activity_id","org_user_id","attempt") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_files" ADD CONSTRAINT "assignment_files_asset_fk" FOREIGN KEY ("org_id","asset_id") REFERENCES "public"."assets"("org_id","id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
CREATE INDEX "assignment_files_asset_idx" ON "assignment_files" USING btree ("org_id","asset_id");
