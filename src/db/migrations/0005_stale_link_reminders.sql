-- Add clarification link activation & reminder tracking + overdue activity event type
ALTER TABLE clarification_links
  ADD COLUMN IF NOT EXISTS activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_reminded_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_count integer NOT NULL DEFAULT 0;

ALTER TABLE activity_events
  DROP CONSTRAINT IF EXISTS activity_events_type_check;

ALTER TABLE activity_events
  ADD CONSTRAINT activity_events_type_check
  CHECK (event_type IN (
    'project_created',
    'gaps_flagged',
    'link_generated',
    'link_overdue',
    'client_replied',
    'version_updated',
    'task_unblocked',
    'task_completed',
    'scope_committed',
    'security_key_enrolled',
    'security_key_revoked'
  ));
