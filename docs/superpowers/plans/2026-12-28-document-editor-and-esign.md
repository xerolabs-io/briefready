# Visual Document Editor & Browser E-Sign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a visual field-by-field editor and browser e-sign pad for AI-generated Scope Agreements/Proposals (`project_documents`), backed by AES-256-GCM encryption, HMAC re-sealing, `PATCH /api/projects/[id]?action=document_edit`, and signature embedding in `jsPDF`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Drizzle ORM + Neon Postgres, `jsPDF`, HTML5 Canvas, Zod, Node `--import tsx --test`.

**Spec:** [2026-12-28-document-editor-and-esign-design.md](file:///d:/Projects/briefready/docs/superpowers/specs/2026-12-28-document-editor-and-esign-design.md)

## Tasks
1. **Schema & Migration:** Add `signatureDataUrl`, `signedByName`, `signedByRole`, `signedAt` to `projectDocuments` (`src/db/schema.ts`) and apply `0003_document_editor_and_esign.sql` to Neon Postgres.
2. **Crypto, Integrity & PDF:** Encrypt signature columns in `project-crypto.ts`, extend `signProjectDocument`/`verifyProjectDocument` (preserving unsigned backward compatibility) + `integrity-views.ts` / `loadScopedProjectDetail`, embed PNG signature in `export-document-pdf.ts`, and verify with `tests/document-editor-integrity.test.ts`.
3. **API (`PATCH /api/projects/[id]?action=document_edit`):** Validate document edits + PNG signature payload, re-encrypt, re-seal `integritySig`, and return refreshed detail.
4. **UI (`DocumentEditorModal.tsx`, `ArtifactCards.tsx`, `ProjectChatTab.tsx`, `ProjectBriefTab.tsx`, `ProjectRoom.tsx`):** Build visual editor + Draw/Type e-sign pad + live Preview/PDF export sync across Brief Review & AI Assistant, then run full tests, typecheck, lint, and build.
