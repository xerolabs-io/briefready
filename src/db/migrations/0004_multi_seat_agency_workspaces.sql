-- Idempotent migration for Multi-Seat Agency Workspaces (members, invites, task/project assignment).

CREATE TABLE IF NOT EXISTS workspace_members (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  clerk_user_id TEXT,
  display_name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  is_sample_seat BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS workspace_members_ws_clerk_uidx
  ON workspace_members (workspace_id, clerk_user_id)
  WHERE clerk_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS workspace_members_clerk_status_idx
  ON workspace_members (clerk_user_id, status);

CREATE INDEX IF NOT EXISTS workspace_members_ws_status_idx
  ON workspace_members (workspace_id, status);

CREATE TABLE IF NOT EXISTS workspace_invites (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  invited_label TEXT,
  invited_by_member_id UUID REFERENCES workspace_members(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  accepted_by_clerk_user_id TEXT,
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_invites_ws_created_idx
  ON workspace_invites (workspace_id, created_at DESC);

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS lead_member_id UUID REFERENCES workspace_members(id) ON DELETE SET NULL;

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS assignee_member_id UUID REFERENCES workspace_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tasks_ws_assignee_idx
  ON tasks (workspace_id, assignee_member_id);
