import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface SnapshotItem {
  id: string;
  category: string;
  fieldKey: string | null;
  label: string;
  value: string;
  status: 'confirmed' | 'unclear' | 'missing';
  verbatimQuote: string | null;
}

export interface BriefSnapshot {
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  items: SnapshotItem[];
}

export interface BriefDiff {
  flippedToConfirmed: Array<{
    itemId: string;
    label: string;
    previousValue: string;
    newValue: string;
  }>;
  added: Array<{ itemId: string; label: string; status: string; value: string }>;
  changed: Array<{
    itemId: string;
    label: string;
    previousValue: string;
    newValue: string;
  }>;
  dropped: Array<{ itemId: string; label: string }>;
}

export const PLAN_TIERS = ['starter', 'pro', 'studio'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const BILLING_INTERVALS = ['monthly', 'annual'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey(),
    clerkUserId: text('clerk_user_id').unique(),
    demoSessionId: text('demo_session_id').unique(),
    isDemo: boolean('is_demo').notNull().default(false),
    email: text('email'),
    displayName: text('display_name').notNull().default('Freelancer'),
    weeklyCapacityHours: integer('weekly_capacity_hours').notNull().default(40),
    planTier: text('plan_tier').notNull().default('starter'),
    billingInterval: text('billing_interval').notNull().default('monthly'),
    planStatus: text('plan_status').notNull().default('active'),
    billingEmail: text('billing_email'),
    planUpdatedAt: timestamp('plan_updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    demoExpiresAt: timestamp('demo_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'workspaces_owner_check',
      sql`(${table.clerkUserId} is not null) or (${table.demoSessionId} is not null)`,
    ),
    check(
      'workspaces_capacity_check',
      sql`${table.weeklyCapacityHours} > 0 and ${table.weeklyCapacityHours} <= 168`,
    ),
    check(
      'workspaces_plan_tier_check',
      sql`${table.planTier} in ('starter', 'pro', 'studio')`,
    ),
    check(
      'workspaces_billing_interval_check',
      sql`${table.billingInterval} in ('monthly', 'annual')`,
    ),
    check(
      'workspaces_plan_status_check',
      sql`${table.planStatus} in ('active')`,
    ),
  ],
);

export const WORKSPACE_ROLES = ['owner', 'admin', 'member'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const INVITE_ROLES = ['admin', 'member'] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    clerkUserId: text('clerk_user_id'),
    displayName: text('display_name').notNull(),
    email: text('email'),
    role: text('role').notNull().default('member'),
    specialty: text('specialty'),
    weeklyCapacityHours: integer('weekly_capacity_hours').notNull().default(40),
    status: text('status').notNull().default('active'),
    isSampleSeat: boolean('is_sample_seat').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_clerk_uidx')
      .on(table.workspaceId, table.clerkUserId)
      .where(sql`${table.clerkUserId} is not null`),
    index('workspace_members_clerk_status_idx').on(
      table.clerkUserId,
      table.status,
    ),
    index('workspace_members_ws_status_idx').on(
      table.workspaceId,
      table.status,
    ),
    check(
      'workspace_members_role_check',
      sql`${table.role} in ('owner', 'admin', 'member')`,
    ),
    check(
      'workspace_members_capacity_check',
      sql`${table.weeklyCapacityHours} > 0 and ${table.weeklyCapacityHours} <= 168`,
    ),
    check(
      'workspace_members_status_check',
      sql`${table.status} in ('active', 'removed')`,
    ),
  ],
);

export const workspaceInvites = pgTable(
  'workspace_invites',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    role: text('role').notNull().default('member'),
    invitedLabel: text('invited_label'),
    invitedByMemberId: uuid('invited_by_member_id').references(
      () => workspaceMembers.id,
      { onDelete: 'set null' },
    ),
    status: text('status').notNull().default('pending'),
    acceptedByClerkUserId: text('accepted_by_clerk_user_id'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('workspace_invites_ws_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
    check(
      'workspace_invites_role_check',
      sql`${table.role} in ('admin', 'member')`,
    ),
    check(
      'workspace_invites_status_check',
      sql`${table.status} in ('pending', 'accepted', 'revoked')`,
    ),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    clientName: text('client_name').notNull().default('Client'),
    sourceChannel: text('source_channel').notNull().default('paste'),
    rawMessage: text('raw_message').notNull(),
    triageStatus: text('triage_status').notNull().default('needs_reply'),
    riskLevel: text('risk_level').notNull().default('high'),
    priorityScore: integer('priority_score').notNull().default(50),
    summary: text('summary'),
    deadlineText: text('deadline_text').notNull().default('To be confirmed'),
    budgetText: text('budget_text').notNull().default('To be confirmed'),
    estimatedHoursMin: integer('estimated_hours_min'),
    estimatedHoursMax: integer('estimated_hours_max'),
    isCommitted: boolean('is_committed').notNull().default(false),
    leadMemberId: uuid('lead_member_id').references(() => workspaceMembers.id, {
      onDelete: 'set null',
    }),
    currentVersion: integer('current_version').notNull().default(1),
    lastAnalyzedAt: timestamp('last_analyzed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('projects_workspace_id_idx').on(table.workspaceId),
    index('projects_workspace_priority_idx').on(
      table.workspaceId,
      table.priorityScore,
    ),
    index('projects_workspace_triage_idx').on(
      table.workspaceId,
      table.triageStatus,
    ),
    check(
      'projects_source_channel_check',
      sql`${table.sourceChannel} in ('paste', 'csv_batch', 'demo')`,
    ),
    check(
      'projects_triage_status_check',
      sql`${table.triageStatus} in ('needs_reply', 'ready_to_build', 'in_progress', 'completed', 'archived')`,
    ),
    check(
      'projects_risk_level_check',
      sql`${table.riskLevel} in ('high', 'medium', 'low')`,
    ),
    check(
      'projects_priority_score_check',
      sql`${table.priorityScore} >= 0 and ${table.priorityScore} <= 100`,
    ),
  ],
);

export const briefVersions = pgTable(
  'brief_versions',
  {
    id: uuid('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    sourceType: text('source_type').notNull(),
    snapshotJson: jsonb('snapshot_json').$type<BriefSnapshot>().notNull(),
    diffJson: jsonb('diff_json').$type<BriefDiff | null>(),
    integritySig: text('integrity_sig'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('brief_versions_project_id_idx').on(table.projectId),
    uniqueIndex('brief_versions_project_version_uidx').on(
      table.projectId,
      table.versionNumber,
    ),
    check(
      'brief_versions_source_type_check',
      sql`${table.sourceType} in ('initial_analysis', 'client_link_reply', 'pasted_reply', 'manual_edit', 'seed')`,
    ),
  ],
);

export const briefItems = pgTable(
  'brief_items',
  {
    id: uuid('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    fieldKey: text('field_key'),
    label: text('label').notNull(),
    value: text('value').notNull().default('To be confirmed'),
    status: text('status').notNull().default('missing'),
    verbatimQuote: text('verbatim_quote'),
    quoteStart: integer('quote_start'),
    quoteEnd: integer('quote_end'),
    isLockedByFreelancer: boolean('is_locked_by_freelancer')
      .notNull()
      .default(false),
    resolvedInVersion: integer('resolved_in_version'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('brief_items_project_id_idx').on(table.projectId),
    index('brief_items_project_status_idx').on(table.projectId, table.status),
    check(
      'brief_items_category_check',
      sql`${table.category} in ('deliverable', 'constraint', 'vague_term', 'missing_info', 'contradiction')`,
    ),
    check(
      'brief_items_status_check',
      sql`${table.status} in ('confirmed', 'unclear', 'missing')`,
    ),
  ],
);

export interface DocumentSection {
  heading: string;
  body: string;
  bullets?: string[];
}

export interface ContractDeliverable {
  id: string;
  title: string;
  included: boolean;
}

export interface PaymentMilestone {
  id: string;
  title: string;
  dueTrigger: string;
  amountLabel: string;
}

export const projectDocuments = pgTable(
  'project_documents',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    docType: text('doc_type').notNull().default('agreement'),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    sectionsJson: jsonb('sections_json').$type<DocumentSection[]>().notNull(),
    deliverablesJson: jsonb('deliverables_json')
      .$type<ContractDeliverable[]>()
      .notNull()
      .default([]),
    milestonesJson: jsonb('milestones_json')
      .$type<PaymentMilestone[]>()
      .notNull()
      .default([]),
    disclaimer: text('disclaimer'),
    signatureDataUrl: text('signature_data_url'),
    signedByName: text('signed_by_name'),
    signedByRole: text('signed_by_role'),
    signedAt: timestamp('signed_at', { withTimezone: true }),
    clientSignatureDataUrl: text('client_signature_data_url'),
    clientSignedByName: text('client_signed_by_name'),
    clientSignedAt: timestamp('client_signed_at', { withTimezone: true }),
    clientApprovalToken: text('client_approval_token'),
    isScopeLocked: boolean('is_scope_locked').notNull().default(false),
    integritySig: text('integrity_sig'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('project_documents_project_idx').on(
      table.projectId,
      table.createdAt,
    ),
    check(
      'project_documents_type_check',
      sql`${table.docType} in ('agreement', 'proposal', 'scope_summary')`,
    ),
  ],
);

export const LINK_TYPES = ['clarification', 'contract_approval'] as const;
export type ClarificationLinkType = (typeof LINK_TYPES)[number];

export const clarificationLinks = pgTable(
  'clarification_links',
  {
    id: uuid('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    linkType: text('link_type').notNull().default('clarification'),
    documentId: uuid('document_id').references(() => projectDocuments.id, {
      onDelete: 'set null',
    }),
    token: text('token').notNull().unique(),
    roundNumber: integer('round_number').notNull().default(1),
    status: text('status').notNull().default('active'),
    introMessage: text('intro_message').notNull(),
    clientNote: text('client_note'),
    integritySig: text('integrity_sig'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    lastRemindedAt: timestamp('last_reminded_at', { withTimezone: true }),
    reminderCount: integer('reminder_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('clarification_links_project_id_idx').on(table.projectId),
    index('clarification_links_document_idx').on(table.documentId),
    index('clarification_links_project_round_idx').on(
      table.projectId,
      table.roundNumber,
    ),
    check(
      'clarification_links_status_check',
      sql`${table.status} in ('draft', 'active', 'submitted', 'expired')`,
    ),
    check(
      'clarification_links_type_check',
      sql`${table.linkType} in ('clarification', 'contract_approval')`,
    ),
  ],
);

export const clarificationQuestions = pgTable(
  'clarification_questions',
  {
    id: uuid('id').primaryKey(),
    linkId: uuid('link_id')
      .notNull()
      .references(() => clarificationLinks.id, { onDelete: 'cascade' }),
    briefItemId: uuid('brief_item_id').references(() => briefItems.id, {
      onDelete: 'set null',
    }),
    priorityOrder: integer('priority_order').notNull(),
    questionText: text('question_text').notNull(),
    whyItMatters: text('why_it_matters'),
    answerText: text('answer_text'),
    answerClarity: text('answer_clarity').notNull().default('pending'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (table) => [
    index('clarification_questions_link_id_idx').on(table.linkId),
    index('clarification_questions_brief_item_id_idx').on(table.briefItemId),
    check(
      'clarification_questions_order_check',
      sql`${table.priorityOrder} >= 1 and ${table.priorityOrder} <= 10`,
    ),
    check(
      'clarification_questions_clarity_check',
      sql`${table.answerClarity} in ('pending', 'confirmed', 'still_unclear')`,
    ),
  ],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, {
      onDelete: 'cascade',
    }),
    briefItemId: uuid('brief_item_id').references(() => briefItems.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    status: text('status').notNull().default('blocked_waiting_on_client'),
    priority: text('priority').notNull().default('normal'),
    estimatedHours: integer('estimated_hours').notNull().default(2),
    dueDate: timestamp('due_date', { withTimezone: true }),
    assigneeMemberId: uuid('assignee_member_id').references(
      () => workspaceMembers.id,
      { onDelete: 'set null' },
    ),
    notes: text('notes'),
    checklistJson: jsonb('checklist_json')
      .$type<ChecklistItem[]>()
      .notNull()
      .default([]),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('tasks_workspace_id_idx').on(table.workspaceId),
    index('tasks_project_id_idx').on(table.projectId),
    index('tasks_brief_item_id_idx').on(table.briefItemId),
    index('tasks_workspace_status_idx').on(table.workspaceId, table.status),
    index('tasks_ws_assignee_idx').on(table.workspaceId, table.assigneeMemberId),
    check(
      'tasks_status_check',
      sql`${table.status} in ('ready_to_start', 'blocked_waiting_on_client', 'done')`,
    ),
    check(
      'tasks_priority_check',
      sql`${table.priority} in ('urgent', 'high', 'normal', 'low')`,
    ),
    check('tasks_estimated_hours_check', sql`${table.estimatedHours} >= 0`),
  ],
);

export const workspaceNotes = pgTable(
  'workspace_notes',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull().default('Untitled Note'),
    category: text('category').notNull().default('general'),
    content: text('content').notNull().default(''),
    checklistJson: jsonb('checklist_json')
      .$type<ChecklistItem[]>()
      .notNull()
      .default([]),
    isPinned: boolean('is_pinned').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('workspace_notes_workspace_idx').on(table.workspaceId),
    index('workspace_notes_project_idx').on(table.workspaceId, table.projectId),
    check(
      'workspace_notes_category_check',
      sql`${table.category} in ('general', 'meeting', 'spec', 'checklist')`,
    ),
  ],
);

export const workerJobs = pgTable(
  'worker_jobs',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    linkId: uuid('link_id').references(() => clarificationLinks.id, {
      onDelete: 'set null',
    }),
    jobType: text('job_type').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    lastError: text('last_error'),
    workerId: text('worker_id'),
    nextRunAt: timestamp('next_run_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('worker_jobs_workspace_id_idx').on(table.workspaceId),
    index('worker_jobs_project_id_idx').on(table.projectId),
    index('worker_jobs_link_id_idx').on(table.linkId),
    index('worker_jobs_pending_idx')
      .on(table.nextRunAt, table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    check(
      'worker_jobs_type_check',
      sql`${table.jobType} in ('analyze_brief', 'resolve_client_reply')`,
    ),
    check(
      'worker_jobs_status_check',
      sql`${table.status} in ('pending', 'processing', 'completed', 'failed')`,
    ),
  ],
);

export const projectMessages = pgTable(
  'project_messages',
  {
    id: uuid('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    messageKind: text('message_kind').notNull().default('chat'),
    content: text('content').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('project_messages_project_created_idx').on(
      table.projectId,
      table.createdAt,
    ),
    check(
      'project_messages_role_check',
      sql`${table.role} in ('freelancer', 'assistant', 'system')`,
    ),
    check(
      'project_messages_kind_check',
      sql`${table.messageKind} in ('chat', 'intake_note', 'ai_analysis', 'client_reply_summary', 'follow_up_draft')`,
    ),
  ],
);

export const activityEvents = pgTable(
  'activity_events',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, {
      onDelete: 'cascade',
    }),
    eventType: text('event_type').notNull(),
    title: text('title').notNull(),
    detail: text('detail'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('activity_events_workspace_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
    index('activity_events_project_idx').on(table.projectId),
    check(
      'activity_events_type_check',
      sql`${table.eventType} in ('project_created', 'gaps_flagged', 'link_generated', 'link_overdue', 'client_replied', 'version_updated', 'task_unblocked', 'task_completed', 'scope_committed', 'security_key_enrolled', 'security_key_revoked')`,
    ),
  ],
);

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    bucketKey: text('bucket_key').primaryKey(),
    millitokens: integer('millitokens').notNull(),
    maxMillitokens: integer('max_millitokens').notNull(),
    refillPerSecMt: integer('refill_per_sec_mt').notNull(),
    lastRefillAt: timestamp('last_refill_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('rate_limit_buckets_expires_idx').on(table.expiresAt),
    check('rate_limit_millitokens_check', sql`${table.millitokens} >= 0`),
  ],
);

export const workspaceSigningKeys = pgTable(
  'workspace_signing_keys',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    actorScope: text('actor_scope').notNull(),
    publicKeySpki: text('public_key_spki').notNull(),
    keyFingerprint: text('key_fingerprint').notNull(),
    deviceLabel: text('device_label').notNull().default('Browser'),
    status: text('status').notNull().default('active'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedSessionId: text('revoked_session_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('workspace_signing_keys_ws_actor_idx').on(
      table.workspaceId,
      table.actorScope,
      table.status,
    ),
    uniqueIndex('workspace_signing_keys_ws_fp_uidx').on(
      table.workspaceId,
      table.keyFingerprint,
    ),
    check(
      'workspace_signing_keys_status_check',
      sql`${table.status} in ('active', 'revoked')`,
    ),
  ],
);

export const signatureNonces = pgTable(
  'signature_nonces',
  {
    nonceHash: text('nonce_hash').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('signature_nonces_expires_idx').on(table.expiresAt)],
);

export const billingInvoices = pgTable(
  'billing_invoices',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    invoiceNumber: text('invoice_number').notNull().unique(),
    planTier: text('plan_tier').notNull(),
    billingInterval: text('billing_interval').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    cardBrand: text('card_brand'),
    cardLast4: text('card_last4'),
    billingName: text('billing_name').notNull(),
    billingEmail: text('billing_email').notNull(),
    status: text('status').notNull().default('paid'),
    deliveryMode: text('delivery_mode').notNull().default('in_app_receipt'),
    integritySig: text('integrity_sig'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('billing_invoices_ws_created_idx').on(
      table.workspaceId,
      table.createdAt,
    ),
    check(
      'billing_invoices_plan_tier_check',
      sql`${table.planTier} in ('starter', 'pro', 'studio')`,
    ),
    check(
      'billing_invoices_interval_check',
      sql`${table.billingInterval} in ('monthly', 'annual')`,
    ),
    check(
      'billing_invoices_amount_check',
      sql`${table.amountCents} >= 0`,
    ),
    check(
      'billing_invoices_status_check',
      sql`${table.status} in ('paid', 'free_switch')`,
    ),
    check(
      'billing_invoices_delivery_check',
      sql`${table.deliveryMode} in ('in_app_receipt', 'email_sent')`,
    ),
  ],
);

export const contactMessages = pgTable(
  'contact_messages',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    source: text('source').notNull().default('footer'),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, {
      onDelete: 'set null',
    }),
    ipHash: text('ip_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('contact_messages_created_idx').on(table.createdAt),
    index('contact_messages_source_idx').on(table.source, table.createdAt),
    check(
      'contact_messages_source_check',
      sql`${table.source} in ('privacy_policy', 'footer', 'other')`,
    ),
  ],
);

export type Workspace = typeof workspaces.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type BriefVersion = typeof briefVersions.$inferSelect;
export type BriefItem = typeof briefItems.$inferSelect;
export type ClarificationLink = typeof clarificationLinks.$inferSelect;
export type ClarificationQuestion = typeof clarificationQuestions.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type WorkerJob = typeof workerJobs.$inferSelect;
export type ProjectMessage = typeof projectMessages.$inferSelect;
export type ActivityEvent = typeof activityEvents.$inferSelect;
export type ProjectDocument = typeof projectDocuments.$inferSelect;
export type WorkspaceNote = typeof workspaceNotes.$inferSelect;
export type RateLimitBucket = typeof rateLimitBuckets.$inferSelect;
export type WorkspaceSigningKey = typeof workspaceSigningKeys.$inferSelect;
export type SignatureNonce = typeof signatureNonces.$inferSelect;
export type BillingInvoice = typeof billingInvoices.$inferSelect;
export type NewBillingInvoice = typeof billingInvoices.$inferInsert;
export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type NewWorkspaceMember = typeof workspaceMembers.$inferInsert;
export type WorkspaceInvite = typeof workspaceInvites.$inferSelect;
export type NewWorkspaceInvite = typeof workspaceInvites.$inferInsert;
export type ContactMessage = typeof contactMessages.$inferSelect;
export type NewContactMessage = typeof contactMessages.$inferInsert;
