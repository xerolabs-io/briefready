-- Idempotent migration for Visual Document Editor & Browser E-Signing.

ALTER TABLE project_documents
  ADD COLUMN IF NOT EXISTS signature_data_url TEXT,
  ADD COLUMN IF NOT EXISTS signed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS signed_by_role TEXT,
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;
