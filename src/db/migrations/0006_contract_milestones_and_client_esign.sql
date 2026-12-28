-- Add structured contract deliverables, payment milestones, scope lock, and client e-sign fields
ALTER TABLE project_documents
  ADD COLUMN IF NOT EXISTS deliverables_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS milestones_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS client_signature_data_url text,
  ADD COLUMN IF NOT EXISTS client_signed_by_name text,
  ADD COLUMN IF NOT EXISTS client_signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_approval_token text,
  ADD COLUMN IF NOT EXISTS is_scope_locked boolean NOT NULL DEFAULT false;

ALTER TABLE clarification_links
  ADD COLUMN IF NOT EXISTS link_type text NOT NULL DEFAULT 'clarification',
  ADD COLUMN IF NOT EXISTS document_id uuid REFERENCES project_documents(id) ON DELETE SET NULL;

ALTER TABLE clarification_links
  DROP CONSTRAINT IF EXISTS clarification_links_type_check;

ALTER TABLE clarification_links
  ADD CONSTRAINT clarification_links_type_check
  CHECK (link_type IN ('clarification', 'contract_approval'));

CREATE INDEX IF NOT EXISTS clarification_links_document_idx
  ON clarification_links(document_id);
