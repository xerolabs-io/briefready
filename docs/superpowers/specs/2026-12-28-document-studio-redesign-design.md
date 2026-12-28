# Document Preview Modal & Full Contract Studio Redesign

## Direction (Unslop Paper & Ink Craft)
- **Product:** Tactile A4 paper contract preview modal inside project workspaces plus a full-screen split-pane editing studio at `/projects/[id]/documents/[docId]`.
- **Character:** Quiet, deliberate, structured, tactile.
- **World:** Cotton paper (`#fcfbf8`), crisp ink (`#111827`), and neutral drafting desk chrome (`--t-surface-low` / `--t-surface-card`).
- **Moments:** The rendered A4 paper contract sheet itself (`DocumentPaperSheet`), mirroring `downloadProjectDocumentPdf` layout, tables, checkboxes, and ink signatures.
- **Signature:** 4px indigo rule anchoring the top edge of the paper sheet paired with tabular status metadata.

## Chosen Approach (Approach A)
1. **Centered Modal (`DocumentEditorModal`):**
   - Replaces the cramped right-pinned drawer with a generous centered dialog (`max-w-4xl`, `max-h-[90vh]`) framing the live A4 paper sheet on a quiet drafting desk background.
   - Provides only focused quick actions: `Copy Text`, `Copy/Publish Client Sign-Off Link (/q/[token])`, inline `Quick E-Sign`, `Edit in Full Studio` link, and `Download PDF`.
2. **Dedicated Split-Pane Contract Studio (`/projects/[id]/documents/[docId]`):**
   - Full-viewport 2-column studio (`lg:grid-cols-12`): left side holds uncrowded, sentence-case structured editing panels (`Details`, `Deliverables`, `Payment Milestones`, `Clauses & Sections`, `Signatures & Client Link`); right side renders a sticky live A4 paper sheet updating as the user edits or signs.
   - Read-only locked banner (`isScopeLocked`) protects client-signed contracts from modification while keeping **Download Signed PDF** accessible.
