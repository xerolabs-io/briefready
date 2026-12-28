-- Idempotent billing plans & signed invoices schema migration.

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'starter',
  ADD COLUMN IF NOT EXISTS billing_interval TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS plan_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS billing_email TEXT,
  ADD COLUMN IF NOT EXISTS plan_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE workspaces
  DROP CONSTRAINT IF EXISTS workspaces_plan_tier_check,
  ADD CONSTRAINT workspaces_plan_tier_check
  CHECK (plan_tier IN ('starter', 'pro', 'studio'));

ALTER TABLE workspaces
  DROP CONSTRAINT IF EXISTS workspaces_billing_interval_check,
  ADD CONSTRAINT workspaces_billing_interval_check
  CHECK (billing_interval IN ('monthly', 'annual'));

ALTER TABLE workspaces
  DROP CONSTRAINT IF EXISTS workspaces_plan_status_check,
  ADD CONSTRAINT workspaces_plan_status_check
  CHECK (plan_status IN ('active'));

CREATE TABLE IF NOT EXISTS billing_invoices (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL UNIQUE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('starter', 'pro', 'studio')),
  billing_interval TEXT NOT NULL CHECK (billing_interval IN ('monthly', 'annual')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  card_brand TEXT,
  card_last4 TEXT,
  billing_name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'free_switch')),
  delivery_mode TEXT NOT NULL DEFAULT 'in_app_receipt' CHECK (delivery_mode IN ('in_app_receipt', 'email_sent')),
  integrity_sig TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_invoices_ws_created_idx
  ON billing_invoices (workspace_id, created_at DESC);
