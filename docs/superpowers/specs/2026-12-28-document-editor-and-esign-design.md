# Visual Field-by-Field Document Editor & Browser E-Signing Design

**Date:** 2026-12-28  
**Project:** BriefReady  
**Status:** Approved Scope — Building Part 1 of 2

---

## 1. Intent & Why

AI-generated Scope Agreements, Client Proposals, and Scope Summaries in BriefReady (`project_documents`) are currently read-only after generation: users can preview them, copy text, or export via `jsPDF` (gated by `integrity_sig`), and any edits require re-prompting the AI Assistant. Furthermore, there is no way for the freelancer/user to sign the document directly inside the browser and embed their signature into the exported PDF.

This feature adds a visual field-by-field document editor and browser e-signing workflow directly inside the Project Room (for both the AI Assistant and Brief Review tabs), preserving AES-256-GCM encryption at rest and HMAC-SHA256 `integrity_sig` tamper protection.

---

## 2. Goals & Non-Goals

### Goals
- **Visual Field-by-Field Editor:** Edit `docType`, `title`, `subtitle`, `disclaimer`, and structured `sectionsJson` (add/remove/reorder sections, edit heading/body, add/remove/edit bullet points) directly in a side-over editor drawer.
- **Browser E-Signing (User-Signed):** Support both **Draw Signature** (HTML5 `<canvas>` pointer/touch pad) and **Type Signature** (rendered to crisp PNG data URL), alongside **Signer Name** and **Role / Title**, with optional Clear Signature.
- **Encryption & Re-Sealing:** Store `signatureDataUrl`, `signedByName`, `signedByRole`, and `signedAt` on `project_documents`, encrypting signature fields with AES-256-GCM and re-computing `integrity_sig` via `signProjectDocument` whenever the document is edited or signed.
- **Signed PDF Export:** Embed the user's PNG signature image, printed name, role, and signed timestamp into the exported `jsPDF` document (`downloadProjectDocumentPdf`).
- **Live Sync Across Tabs:** `RoomDocument` updates sync immediately between **Brief Review** (`Documents` list) and **AI Assistant** (`ArtifactCard` + Preview).

### Non-Goals
- Public unauthenticated client signing links (`/doc/[token]`): signing in this phase is performed solely by the BriefReady workspace user in the browser.
- Multi-seat agency workspaces & team invites (scoped as Part 2 immediately following this feature).

---

## 3. Architecture & Changes

1. **Schema & Migration (`src/db/schema.ts`, `src/db/migrations/0003_document_editor_and_esign.sql`):**
   - Add `signatureDataUrl`, `signedByName`, `signedByRole`, `signedAt` to `projectDocuments`.
2. **Encryption & Integrity (`src/lib/security/project-crypto.ts`, `src/lib/security/integrity.ts`):**
   - Add `signatureDataUrl`, `signedByName`, `signedByRole` to `DOC_STR_COLS` for AES-256-GCM encryption.
   - Extend `signProjectDocument` / `verifyProjectDocument` cleanly so unsigned docs keep backward-compatible HMAC payloads while signed docs bind `signedByName`, `signedByRole`, `signedAtIso`, and `signatureSha256` into `integritySig`.
3. **API (`PATCH /api/projects/[id]?action=document_edit`):**
   - Secured via `requireSecuredWorkspaceRequest(request, { rateLimitPool: 'workspace_write', readJsonBody: true, maxBodyBytes: 256 * 1024 })`.
   - Validates fields + PNG data URL prefix/size (`data:image/png;base64,...`, max 120 KB), encrypts & re-seals `projectDocuments`, records `version_updated` or `scope_committed`? (actually `activityEvents` optional or silent clean save), and returns refreshed `loadScopedProjectDetail`.
4. **PDF Export (`src/lib/pdf/export-document-pdf.ts`):**
   - Accepts optional `signature: { dataUrl, signedByName, signedByRole, signedAtIso }` and renders the signature image + signer details cleanly inside the signature block.
5. **UI (`src/components/project/DocumentEditorModal.tsx`, `ArtifactCards.tsx`, `ProjectChatTab.tsx`, `ProjectBriefTab.tsx`, `ProjectRoom.tsx`):**
   - Unified Document Preview / Visual Editor / Browser E-Sign drawer accessible from both AI Assistant cards and Brief Review's Documents list.
