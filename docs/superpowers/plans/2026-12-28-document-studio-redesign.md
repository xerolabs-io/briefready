# Implementation Plan: Centered Document Preview Modal & Full Contract Studio

1. **Shared Tactile Paper Sheet & Signature Control**
   - Build `src/components/project/DocumentPaperSheet.tsx` matching `downloadProjectDocumentPdf` (`4px` top indigo accent rule, title/subtitle, 3-column client/project/date block, checked deliverables, 3-column payment milestones table, numbered sections, dual signature lines, and footer disclaimer).
   - Build `src/components/project/SignaturePadControl.tsx` extracting the Draw / Type signature pad (`renderTypedSignaturePng`) without duplication.
2. **Centered Modal (`DocumentEditorModal.tsx`)**
   - Convert from right slide-over drawer to centered modal showcasing `DocumentPaperSheet` inside a quiet desk tray, plus compact bottom bar (`Download PDF`, `Copy Text`, `/q/[token]` link controls, inline Quick E-Sign strip, and `<Link href="/projects/[id]/documents/[docId]">` studio trigger).
   - Pass `projectId` cleanly from `ProjectRoom.tsx` + wire `Edit` triggers in `ProjectBriefTab.tsx` / `ArtifactCards.tsx` to navigate smoothly to `/projects/[id]/documents/[docId]` for full editing while keeping **Preview** opening the centered modal.
3. **Full Contract Studio Route (`/projects/[id]/documents/[docId]`)**
   - Add `src/components/project/DocumentStudioClient.tsx` (`lg:grid-cols-12` left editor workbench + right sticky live `DocumentPaperSheet`) and server loader `src/app/(workspace)/projects/[id]/documents/[docId]/page.tsx` wrapped in `<Suspense>` with `'use cache: private'`.
4. **Verify**
   - Run `node --import tsx --test tests/*.test.ts`, `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, and `npm run build`.
