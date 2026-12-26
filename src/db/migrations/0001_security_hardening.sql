-- Idempotent security hardening migration aligning Neon Postgres with Task 1 schema updates.

ALTER TABLE brief_versions
  ADD COLUMN IF NOT EXISTS integrity_sig TEXT;

ALTER TABLE project_documents
  ADD COLUMN IF NOT EXISTS integrity_sig TEXT;

ALTER TABLE clarification_links
  ADD COLUMN IF NOT EXISTS integrity_sig TEXT;

ALTER TABLE worker_jobs
  ADD COLUMN IF NOT EXISTS next_run_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS worker_jobs_pending_idx;
CREATE INDEX IF NOT EXISTS worker_jobs_pending_idx
  ON worker_jobs (next_run_at, created_at)
  WHERE status = 'pending';

ALTER TABLE activity_events
  DROP CONSTRAINT IF EXISTS activity_events_type_check;

ALTER TABLE activity_events
  ADD CONSTRAINT activity_events_type_check
  CHECK (event_type IN (
    'project_created',
    'gaps_flagged',
    'link_generated',
    'client_replied',
    'version_updated',
    'task_unblocked',
    'task_completed',
    'scope_committed',
    'security_key_enrolled',
    'security_key_revoked'
  ));

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  millitokens INTEGER NOT NULL CHECK (millitokens >= 0),
  max_millitokens INTEGER NOT NULL,
  refill_per_sec_mt INTEGER NOT NULL,
  last_refill_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_idx
  ON rate_limit_buckets (expires_at);

CREATE TABLE IF NOT EXISTS workspace_signing_keys (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_scope TEXT NOT NULL,
  public_key_spki TEXT NOT NULL,
  key_fingerprint TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'Browser',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_session_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_signing_keys_ws_actor_idx
  ON workspace_signing_keys (workspace_id, actor_scope, status);

CREATE UNIQUE INDEX IF NOT EXISTS workspace_signing_keys_ws_fp_uidx
  ON workspace_signing_keys (workspace_id, key_fingerprint);

CREATE TABLE IF NOT EXISTS signature_nonces (
  nonce_hash TEXT PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS signature_nonces_expires_idx
  ON signature_nonces (expires_at);
