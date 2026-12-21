CREATE TABLE "brief_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"category" text NOT NULL,
	"field_key" text,
	"label" text NOT NULL,
	"value" text DEFAULT 'To be confirmed' NOT NULL,
	"status" text DEFAULT 'missing' NOT NULL,
	"verbatim_quote" text,
	"quote_start" integer,
	"quote_end" integer,
	"is_locked_by_freelancer" boolean DEFAULT false NOT NULL,
	"resolved_in_version" integer,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brief_items_category_check" CHECK ("brief_items"."category" in ('deliverable', 'constraint', 'vague_term', 'missing_info', 'contradiction')),
	CONSTRAINT "brief_items_status_check" CHECK ("brief_items"."status" in ('confirmed', 'unclear', 'missing'))
);
--> statement-breakpoint
CREATE TABLE "brief_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"source_type" text NOT NULL,
	"snapshot_json" jsonb NOT NULL,
	"diff_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brief_versions_source_type_check" CHECK ("brief_versions"."source_type" in ('initial_analysis', 'client_link_reply', 'pasted_reply', 'manual_edit', 'seed'))
);
--> statement-breakpoint
CREATE TABLE "clarification_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"token" text NOT NULL,
	"round_number" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"intro_message" text NOT NULL,
	"client_note" text,
	"submitted_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clarification_links_token_unique" UNIQUE("token"),
	CONSTRAINT "clarification_links_status_check" CHECK ("clarification_links"."status" in ('active', 'submitted', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "clarification_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" uuid NOT NULL,
	"brief_item_id" uuid,
	"priority_order" integer NOT NULL,
	"question_text" text NOT NULL,
	"why_it_matters" text,
	"answer_text" text,
	"answer_clarity" text DEFAULT 'pending' NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "clarification_questions_order_check" CHECK ("clarification_questions"."priority_order" >= 1 and "clarification_questions"."priority_order" <= 5),
	CONSTRAINT "clarification_questions_clarity_check" CHECK ("clarification_questions"."answer_clarity" in ('pending', 'confirmed', 'still_unclear'))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"client_name" text DEFAULT 'Client' NOT NULL,
	"source_channel" text DEFAULT 'paste' NOT NULL,
	"raw_message" text NOT NULL,
	"triage_status" text DEFAULT 'needs_reply' NOT NULL,
	"risk_level" text DEFAULT 'high' NOT NULL,
	"priority_score" integer DEFAULT 50 NOT NULL,
	"summary" text,
	"deadline_text" text DEFAULT 'To be confirmed' NOT NULL,
	"budget_text" text DEFAULT 'To be confirmed' NOT NULL,
	"estimated_hours_min" integer,
	"estimated_hours_max" integer,
	"is_committed" boolean DEFAULT false NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"last_analyzed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_source_channel_check" CHECK ("projects"."source_channel" in ('paste', 'csv_batch', 'demo')),
	CONSTRAINT "projects_triage_status_check" CHECK ("projects"."triage_status" in ('needs_reply', 'ready_to_build', 'in_progress', 'completed', 'archived')),
	CONSTRAINT "projects_risk_level_check" CHECK ("projects"."risk_level" in ('high', 'medium', 'low')),
	CONSTRAINT "projects_priority_score_check" CHECK ("projects"."priority_score" >= 0 and "projects"."priority_score" <= 100)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"brief_item_id" uuid,
	"title" text NOT NULL,
	"status" text DEFAULT 'blocked_waiting_on_client' NOT NULL,
	"estimated_hours" integer DEFAULT 2 NOT NULL,
	"due_date" timestamp with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" in ('ready_to_start', 'blocked_waiting_on_client', 'done')),
	CONSTRAINT "tasks_estimated_hours_check" CHECK ("tasks"."estimated_hours" >= 0)
);
--> statement-breakpoint
CREATE TABLE "worker_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"link_id" uuid,
	"job_type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_error" text,
	"worker_id" text,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_jobs_type_check" CHECK ("worker_jobs"."job_type" in ('analyze_brief', 'resolve_client_reply')),
	CONSTRAINT "worker_jobs_status_check" CHECK ("worker_jobs"."status" in ('pending', 'processing', 'completed', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clerk_user_id" text,
	"demo_session_id" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"email" text,
	"display_name" text DEFAULT 'Freelancer' NOT NULL,
	"weekly_capacity_hours" integer DEFAULT 40 NOT NULL,
	"demo_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_clerk_user_id_unique" UNIQUE("clerk_user_id"),
	CONSTRAINT "workspaces_demo_session_id_unique" UNIQUE("demo_session_id"),
	CONSTRAINT "workspaces_owner_check" CHECK (("workspaces"."clerk_user_id" is not null) or ("workspaces"."demo_session_id" is not null)),
	CONSTRAINT "workspaces_capacity_check" CHECK ("workspaces"."weekly_capacity_hours" > 0 and "workspaces"."weekly_capacity_hours" <= 168)
);
--> statement-breakpoint
ALTER TABLE "brief_items" ADD CONSTRAINT "brief_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief_versions" ADD CONSTRAINT "brief_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_links" ADD CONSTRAINT "clarification_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_link_id_clarification_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."clarification_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_brief_item_id_brief_items_id_fk" FOREIGN KEY ("brief_item_id") REFERENCES "public"."brief_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_brief_item_id_brief_items_id_fk" FOREIGN KEY ("brief_item_id") REFERENCES "public"."brief_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_link_id_clarification_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."clarification_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brief_items_project_id_idx" ON "brief_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "brief_items_project_status_idx" ON "brief_items" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "brief_versions_project_id_idx" ON "brief_versions" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "brief_versions_project_version_uidx" ON "brief_versions" USING btree ("project_id","version_number");--> statement-breakpoint
CREATE INDEX "clarification_links_project_id_idx" ON "clarification_links" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "clarification_links_project_round_idx" ON "clarification_links" USING btree ("project_id","round_number");--> statement-breakpoint
CREATE INDEX "clarification_questions_link_id_idx" ON "clarification_questions" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "clarification_questions_brief_item_id_idx" ON "clarification_questions" USING btree ("brief_item_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_id_idx" ON "projects" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_priority_idx" ON "projects" USING btree ("workspace_id","priority_score");--> statement-breakpoint
CREATE INDEX "projects_workspace_triage_idx" ON "projects" USING btree ("workspace_id","triage_status");--> statement-breakpoint
CREATE INDEX "tasks_workspace_id_idx" ON "tasks" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "tasks_project_id_idx" ON "tasks" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "tasks_brief_item_id_idx" ON "tasks" USING btree ("brief_item_id");--> statement-breakpoint
CREATE INDEX "tasks_workspace_status_idx" ON "tasks" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "worker_jobs_workspace_id_idx" ON "worker_jobs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_project_id_idx" ON "worker_jobs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_link_id_idx" ON "worker_jobs" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_pending_idx" ON "worker_jobs" USING btree ("created_at") WHERE "worker_jobs"."status" = 'pending';