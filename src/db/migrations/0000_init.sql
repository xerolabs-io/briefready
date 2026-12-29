CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"event_type" text NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_events_type_check" CHECK ("activity_events"."event_type" in ('project_created', 'gaps_flagged', 'link_generated', 'link_overdue', 'client_replied', 'version_updated', 'task_unblocked', 'task_completed', 'scope_committed', 'security_key_enrolled', 'security_key_revoked'))
);
--> statement-breakpoint
CREATE TABLE "billing_invoices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_number" text NOT NULL,
	"plan_tier" text NOT NULL,
	"billing_interval" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"card_brand" text,
	"card_last4" text,
	"billing_name" text NOT NULL,
	"billing_email" text NOT NULL,
	"status" text DEFAULT 'paid' NOT NULL,
	"delivery_mode" text DEFAULT 'in_app_receipt' NOT NULL,
	"integrity_sig" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "billing_invoices_plan_tier_check" CHECK ("billing_invoices"."plan_tier" in ('starter', 'pro', 'studio')),
	CONSTRAINT "billing_invoices_interval_check" CHECK ("billing_invoices"."billing_interval" in ('monthly', 'annual')),
	CONSTRAINT "billing_invoices_amount_check" CHECK ("billing_invoices"."amount_cents" >= 0),
	CONSTRAINT "billing_invoices_status_check" CHECK ("billing_invoices"."status" in ('paid', 'free_switch')),
	CONSTRAINT "billing_invoices_delivery_check" CHECK ("billing_invoices"."delivery_mode" in ('in_app_receipt', 'email_sent'))
);
--> statement-breakpoint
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
	"integrity_sig" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brief_versions_source_type_check" CHECK ("brief_versions"."source_type" in ('initial_analysis', 'client_link_reply', 'pasted_reply', 'manual_edit', 'seed'))
);
--> statement-breakpoint
CREATE TABLE "clarification_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"link_type" text DEFAULT 'clarification' NOT NULL,
	"document_id" uuid,
	"token" text NOT NULL,
	"round_number" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"intro_message" text NOT NULL,
	"client_note" text,
	"integrity_sig" text,
	"submitted_at" timestamp with time zone,
	"activated_at" timestamp with time zone,
	"last_reminded_at" timestamp with time zone,
	"reminder_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clarification_links_token_unique" UNIQUE("token"),
	CONSTRAINT "clarification_links_status_check" CHECK ("clarification_links"."status" in ('draft', 'active', 'submitted', 'expired')),
	CONSTRAINT "clarification_links_type_check" CHECK ("clarification_links"."link_type" in ('clarification', 'contract_approval'))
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
	CONSTRAINT "clarification_questions_order_check" CHECK ("clarification_questions"."priority_order" >= 1 and "clarification_questions"."priority_order" <= 10),
	CONSTRAINT "clarification_questions_clarity_check" CHECK ("clarification_questions"."answer_clarity" in ('pending', 'confirmed', 'still_unclear'))
);
--> statement-breakpoint
CREATE TABLE "project_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"doc_type" text DEFAULT 'agreement' NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"sections_json" jsonb NOT NULL,
	"deliverables_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"milestones_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"disclaimer" text,
	"signature_data_url" text,
	"signed_by_name" text,
	"signed_by_role" text,
	"signed_at" timestamp with time zone,
	"client_signature_data_url" text,
	"client_signed_by_name" text,
	"client_signed_at" timestamp with time zone,
	"client_approval_token" text,
	"is_scope_locked" boolean DEFAULT false NOT NULL,
	"integrity_sig" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_documents_type_check" CHECK ("project_documents"."doc_type" in ('agreement', 'proposal', 'scope_summary'))
);
--> statement-breakpoint
CREATE TABLE "project_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"role" text NOT NULL,
	"message_kind" text DEFAULT 'chat' NOT NULL,
	"content" text NOT NULL,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_messages_role_check" CHECK ("project_messages"."role" in ('freelancer', 'assistant', 'system')),
	CONSTRAINT "project_messages_kind_check" CHECK ("project_messages"."message_kind" in ('chat', 'intake_note', 'ai_analysis', 'client_reply_summary', 'follow_up_draft'))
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
	"lead_member_id" uuid,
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
CREATE TABLE "rate_limit_buckets" (
	"bucket_key" text PRIMARY KEY NOT NULL,
	"millitokens" integer NOT NULL,
	"max_millitokens" integer NOT NULL,
	"refill_per_sec_mt" integer NOT NULL,
	"last_refill_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limit_millitokens_check" CHECK ("rate_limit_buckets"."millitokens" >= 0)
);
--> statement-breakpoint
CREATE TABLE "signature_nonces" (
	"nonce_hash" text PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"brief_item_id" uuid,
	"title" text NOT NULL,
	"status" text DEFAULT 'blocked_waiting_on_client' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"estimated_hours" integer DEFAULT 2 NOT NULL,
	"due_date" timestamp with time zone,
	"assignee_member_id" uuid,
	"notes" text,
	"checklist_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" in ('ready_to_start', 'blocked_waiting_on_client', 'done')),
	CONSTRAINT "tasks_priority_check" CHECK ("tasks"."priority" in ('urgent', 'high', 'normal', 'low')),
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
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_jobs_type_check" CHECK ("worker_jobs"."job_type" in ('analyze_brief', 'resolve_client_reply')),
	CONSTRAINT "worker_jobs_status_check" CHECK ("worker_jobs"."status" in ('pending', 'processing', 'completed', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "workspace_invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"token" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"invited_label" text,
	"invited_by_member_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"accepted_by_clerk_user_id" text,
	"accepted_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_invites_token_unique" UNIQUE("token"),
	CONSTRAINT "workspace_invites_role_check" CHECK ("workspace_invites"."role" in ('admin', 'member')),
	CONSTRAINT "workspace_invites_status_check" CHECK ("workspace_invites"."status" in ('pending', 'accepted', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "workspace_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"clerk_user_id" text,
	"display_name" text NOT NULL,
	"email" text,
	"role" text DEFAULT 'member' NOT NULL,
	"specialty" text,
	"weekly_capacity_hours" integer DEFAULT 40 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_sample_seat" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_role_check" CHECK ("workspace_members"."role" in ('owner', 'admin', 'member')),
	CONSTRAINT "workspace_members_capacity_check" CHECK ("workspace_members"."weekly_capacity_hours" > 0 and "workspace_members"."weekly_capacity_hours" <= 168),
	CONSTRAINT "workspace_members_status_check" CHECK ("workspace_members"."status" in ('active', 'removed'))
);
--> statement-breakpoint
CREATE TABLE "workspace_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text DEFAULT 'Untitled Note' NOT NULL,
	"category" text DEFAULT 'general' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"checklist_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_notes_category_check" CHECK ("workspace_notes"."category" in ('general', 'meeting', 'spec', 'checklist'))
);
--> statement-breakpoint
CREATE TABLE "workspace_signing_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor_scope" text NOT NULL,
	"public_key_spki" text NOT NULL,
	"key_fingerprint" text NOT NULL,
	"device_label" text DEFAULT 'Browser' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_session_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_signing_keys_status_check" CHECK ("workspace_signing_keys"."status" in ('active', 'revoked'))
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
	"plan_tier" text DEFAULT 'starter' NOT NULL,
	"billing_interval" text DEFAULT 'monthly' NOT NULL,
	"plan_status" text DEFAULT 'active' NOT NULL,
	"billing_email" text,
	"plan_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"demo_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_clerk_user_id_unique" UNIQUE("clerk_user_id"),
	CONSTRAINT "workspaces_demo_session_id_unique" UNIQUE("demo_session_id"),
	CONSTRAINT "workspaces_owner_check" CHECK (("workspaces"."clerk_user_id" is not null) or ("workspaces"."demo_session_id" is not null)),
	CONSTRAINT "workspaces_capacity_check" CHECK ("workspaces"."weekly_capacity_hours" > 0 and "workspaces"."weekly_capacity_hours" <= 168),
	CONSTRAINT "workspaces_plan_tier_check" CHECK ("workspaces"."plan_tier" in ('starter', 'pro', 'studio')),
	CONSTRAINT "workspaces_billing_interval_check" CHECK ("workspaces"."billing_interval" in ('monthly', 'annual')),
	CONSTRAINT "workspaces_plan_status_check" CHECK ("workspaces"."plan_status" in ('active'))
);
--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief_items" ADD CONSTRAINT "brief_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief_versions" ADD CONSTRAINT "brief_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_links" ADD CONSTRAINT "clarification_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_links" ADD CONSTRAINT "clarification_links_document_id_project_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."project_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_link_id_clarification_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."clarification_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_brief_item_id_brief_items_id_fk" FOREIGN KEY ("brief_item_id") REFERENCES "public"."brief_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_documents" ADD CONSTRAINT "project_documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_documents" ADD CONSTRAINT "project_documents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_lead_member_id_workspace_members_id_fk" FOREIGN KEY ("lead_member_id") REFERENCES "public"."workspace_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signature_nonces" ADD CONSTRAINT "signature_nonces_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_brief_item_id_brief_items_id_fk" FOREIGN KEY ("brief_item_id") REFERENCES "public"."brief_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_member_id_workspace_members_id_fk" FOREIGN KEY ("assignee_member_id") REFERENCES "public"."workspace_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_jobs" ADD CONSTRAINT "worker_jobs_link_id_clarification_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."clarification_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invites" ADD CONSTRAINT "workspace_invites_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invites" ADD CONSTRAINT "workspace_invites_invited_by_member_id_workspace_members_id_fk" FOREIGN KEY ("invited_by_member_id") REFERENCES "public"."workspace_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_notes" ADD CONSTRAINT "workspace_notes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_notes" ADD CONSTRAINT "workspace_notes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_signing_keys" ADD CONSTRAINT "workspace_signing_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_workspace_created_idx" ON "activity_events" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "activity_events_project_idx" ON "activity_events" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "billing_invoices_ws_created_idx" ON "billing_invoices" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "brief_items_project_id_idx" ON "brief_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "brief_items_project_status_idx" ON "brief_items" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "brief_versions_project_id_idx" ON "brief_versions" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "brief_versions_project_version_uidx" ON "brief_versions" USING btree ("project_id","version_number");--> statement-breakpoint
CREATE INDEX "clarification_links_project_id_idx" ON "clarification_links" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "clarification_links_document_idx" ON "clarification_links" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "clarification_links_project_round_idx" ON "clarification_links" USING btree ("project_id","round_number");--> statement-breakpoint
CREATE INDEX "clarification_questions_link_id_idx" ON "clarification_questions" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "clarification_questions_brief_item_id_idx" ON "clarification_questions" USING btree ("brief_item_id");--> statement-breakpoint
CREATE INDEX "project_documents_project_idx" ON "project_documents" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "project_messages_project_created_idx" ON "project_messages" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "projects_workspace_id_idx" ON "projects" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_priority_idx" ON "projects" USING btree ("workspace_id","priority_score");--> statement-breakpoint
CREATE INDEX "projects_workspace_triage_idx" ON "projects" USING btree ("workspace_id","triage_status");--> statement-breakpoint
CREATE INDEX "rate_limit_buckets_expires_idx" ON "rate_limit_buckets" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "signature_nonces_expires_idx" ON "signature_nonces" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "tasks_workspace_id_idx" ON "tasks" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "tasks_project_id_idx" ON "tasks" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "tasks_brief_item_id_idx" ON "tasks" USING btree ("brief_item_id");--> statement-breakpoint
CREATE INDEX "tasks_workspace_status_idx" ON "tasks" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "tasks_ws_assignee_idx" ON "tasks" USING btree ("workspace_id","assignee_member_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_workspace_id_idx" ON "worker_jobs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_project_id_idx" ON "worker_jobs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_link_id_idx" ON "worker_jobs" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "worker_jobs_pending_idx" ON "worker_jobs" USING btree ("next_run_at","created_at") WHERE "worker_jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "workspace_invites_ws_created_idx" ON "workspace_invites" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_members_ws_clerk_uidx" ON "workspace_members" USING btree ("workspace_id","clerk_user_id") WHERE "workspace_members"."clerk_user_id" is not null;--> statement-breakpoint
CREATE INDEX "workspace_members_clerk_status_idx" ON "workspace_members" USING btree ("clerk_user_id","status");--> statement-breakpoint
CREATE INDEX "workspace_members_ws_status_idx" ON "workspace_members" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "workspace_notes_workspace_idx" ON "workspace_notes" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_notes_project_idx" ON "workspace_notes" USING btree ("workspace_id","project_id");--> statement-breakpoint
CREATE INDEX "workspace_signing_keys_ws_actor_idx" ON "workspace_signing_keys" USING btree ("workspace_id","actor_scope","status");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_signing_keys_ws_fp_uidx" ON "workspace_signing_keys" USING btree ("workspace_id","key_fingerprint");