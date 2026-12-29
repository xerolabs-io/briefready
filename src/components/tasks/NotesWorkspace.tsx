'use client';

import {
  Check,
  CheckSquare,
  Eye,
  FileText,
  FolderKanban,
  Loader2,
  PencilLine,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { MarkdownMessage } from '@/components/project/MarkdownMessage';
import type {
  NoteCategory,
  TaskChecklistItem,
  TaskProjectOption,
  WorkspaceNoteRow,
} from '@/components/tasks/types';

interface NotesWorkspaceProps {
  notes: WorkspaceNoteRow[];
  projects: TaskProjectOption[];
  onCreateNote: (payload?: {
    title?: string;
    category?: NoteCategory;
    projectId?: string | null;
  }) => Promise<WorkspaceNoteRow | null>;
  onPatchNote: (
    noteId: string,
    payload: Record<string, unknown>,
  ) => Promise<WorkspaceNoteRow | null>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<NoteCategory, { label: string; classes: string }> = {
  general: {
    label: 'General Note',
    classes: 'bg-zinc-500/12 text-muted',
  },
  meeting: {
    label: 'Call / Meeting',
    classes: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
  },
  spec: {
    label: 'Scope Spec',
    classes: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  checklist: {
    label: 'Checklist Doc',
    classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
};

function formatUtcShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function NotePageEditor({
  note,
  projects,
  onPatchNote,
  onDeleteNote,
}: {
  note: WorkspaceNoteRow;
  projects: TaskProjectOption[];
  onPatchNote: (
    noteId: string,
    payload: Record<string, unknown>,
  ) => Promise<WorkspaceNoteRow | null>;
  onDeleteNote: (noteId: string) => Promise<void>;
}) {
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [contentDraft, setContentDraft] = useState(note.content);
  const [previewMode, setPreviewMode] = useState(false);
  const [newCheckText, setNewCheckText] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const debounceRef = useRef<number | null>(null);
  const latestDraftRef = useRef({ title: note.title, content: note.content });
  const hasPendingRef = useRef(false);
  const noteIdRef = useRef(note.id);
  const patchRef = useRef(onPatchNote);

  useEffect(() => {
    patchRef.current = onPatchNote;
  }, [onPatchNote]);

  // Flush any pending unsaved text edits cleanly if user switches notes/tabs within 500ms
  useEffect(() => {
    const id = noteIdRef.current;
    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
      if (hasPendingRef.current) {
        const draft = latestDraftRef.current;
        const payload: Record<string, unknown> = { content: draft.content };
        if (draft.title.trim().length > 0) {
          payload.title = draft.title.trim();
        }
        void patchRef.current(id, payload);
      }
    };
  }, []);

  function scheduleTextSave(nextTitle: string, nextContent: string) {
    latestDraftRef.current = { title: nextTitle, content: nextContent };
    hasPendingRef.current = true;
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    setSaveState('saving');
    const noteId = note.id;
    debounceRef.current = window.setTimeout(() => {
      hasPendingRef.current = false;
      const payload: Record<string, unknown> = {
        content: nextContent,
      };
      if (nextTitle.trim().length > 0) {
        payload.title = nextTitle.trim();
      }
      void onPatchNote(noteId, payload).then((ok) => {
        setSaveState(ok ? 'saved' : 'idle');
      });
    }, 500);
  }

  async function saveImmediate(payload: Record<string, unknown>) {
    setSaveState('saving');
    const ok = await onPatchNote(note.id, payload);
    setSaveState(ok ? 'saved' : 'idle');
  }

  function insertBlock(snippet: string) {
    const prefix = contentDraft && !contentDraft.endsWith('\n') ? '\n' : '';
    const next = `${contentDraft}${prefix}${snippet}`;
    setContentDraft(next);
    setPreviewMode(false);
    scheduleTextSave(titleDraft, next);
  }

  async function handleAddChecklist(e: FormEvent) {
    e.preventDefault();
    const text = newCheckText.trim();
    if (!text) return;

    const item: TaskChecklistItem = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `nc-${Date.now()}`,
      text,
      done: false,
    };
    setNewCheckText('');
    await saveImmediate({ checklist: [...note.checklist, item] });
  }

  return (
    <div className="space-y-5">
      {/* Note Page Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={note.category}
            aria-label="Note category"
            onChange={(e) => void saveImmediate({ category: e.target.value })}
            className="bg-subtle rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[12.5px] font-medium"
          >
            <option value="general">General Note</option>
            <option value="meeting">Call / Meeting</option>
            <option value="spec">Scope Spec</option>
            <option value="checklist">Checklist Doc</option>
          </select>

          <select
            value={note.projectId ?? ''}
            aria-label="Link project to note"
            onChange={(e) =>
              void saveImmediate({
                projectId: e.target.value ? e.target.value : null,
              })
            }
            className="bg-subtle max-w-[240px] rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[12.5px]"
          >
            <option value="">All Workspace (Unlinked)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <span className="px-1 text-[12px] text-muted">
            {saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving
              </span>
            ) : saveState === 'saved' ? (
              <span className="inline-flex items-center gap-1 text-emerald-500">
                <Check className="h-3 w-3" />
                Saved
              </span>
            ) : null}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void saveImmediate({ isPinned: !note.isPinned })}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition cursor-pointer ${
              note.isPinned
                ? 'border-indigo-500/45 bg-indigo-500/12 text-indigo-600 dark:text-indigo-300'
                : 'border-[var(--border-subtle)] text-muted hover:text-[var(--text-main)]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{note.isPinned ? 'Pinned' : 'Pin'}</span>
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  hasPendingRef.current = false;
                  if (debounceRef.current) {
                    window.clearTimeout(debounceRef.current);
                    debounceRef.current = null;
                  }
                  await onDeleteNote(note.id);
                  setConfirmDelete(false);
                }}
                className="rounded-full bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-muted cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete note"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-muted transition hover:border-rose-500/40 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Borderless Notion Title */}
      <input
        type="text"
        value={titleDraft}
        maxLength={160}
        aria-label="Note title"
        placeholder="Untitled Note"
        onChange={(e) => {
          setTitleDraft(e.target.value);
          scheduleTextSave(e.target.value, contentDraft);
        }}
        className="w-full border-0 bg-transparent text-[24px] font-semibold tracking-tight placeholder:text-muted/50 focus:outline-none sm:text-[30px]"
      />

      {/* Embedded Notion Checklist Section */}
      <div className="bg-subtle/60 rounded-[20px] border border-[var(--border-subtle)] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckSquare
              className="h-4 w-4 text-indigo-500"
              aria-hidden="true"
            />
            <span className="text-[13.5px] font-semibold">
              Quick Checklist
            </span>
          </div>
          {note.checklist.length > 0 && (
            <span className="font-mono text-[12px] text-muted">
              {note.checklist.filter((c) => c.done).length}/
              {note.checklist.length} done
            </span>
          )}
        </div>

        {note.checklist.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {note.checklist.map((item) => (
              <li
                key={item.id}
                className="group flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition hover:bg-[var(--bg-card)]"
              >
                <label className="flex min-w-0 flex-1 items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => {
                      const next = note.checklist.map((c) =>
                        c.id === item.id ? { ...c, done: !c.done } : c,
                      );
                      void saveImmediate({ checklist: next });
                    }}
                    className="h-4 w-4 rounded accent-indigo-600 cursor-pointer"
                  />
                  <span
                    className={`text-[14px] ${
                      item.done ? 'text-muted line-through' : ''
                    }`}
                  >
                    {item.text}
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const next = note.checklist.filter(
                      (c) => c.id !== item.id,
                    );
                    void saveImmediate({ checklist: next });
                  }}
                  aria-label="Remove item"
                  className="text-muted opacity-0 transition group-hover:opacity-100 hover:text-rose-500 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddChecklist} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={newCheckText}
            onChange={(e) => setNewCheckText(e.target.value)}
            placeholder="Add to-do item inside this note…"
            maxLength={300}
            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[13.5px] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newCheckText.trim()}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-[12.5px] font-medium transition hover:border-indigo-500/40 disabled:opacity-45 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* Notion Block Toolbar + Document Body */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => insertBlock('### Heading\n')}
              className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
            >
              + Heading
            </button>
            <button
              type="button"
              onClick={() => insertBlock('- ')}
              className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
            >
              + Bullet
            </button>
            <button
              type="button"
              onClick={() => insertBlock('> Note: ')}
              className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
            >
              + Callout
            </button>
            <button
              type="button"
              onClick={() => insertBlock('```\n\n```')}
              className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[12px] font-medium text-muted hover:text-[var(--text-main)] cursor-pointer"
            >
              + Code
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium transition hover:border-indigo-500/40 cursor-pointer"
          >
            {previewMode ? (
              <>
                <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Page</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Preview Page</span>
              </>
            )}
          </button>
        </div>

        {previewMode ? (
          <div className="min-h-[260px] rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-5 sm:p-6">
            {contentDraft.trim() ? (
              <MarkdownMessage content={contentDraft} />
            ) : (
              <p className="italic text-muted">
                This page is empty. Switch to Edit Page to start writing.
              </p>
            )}
          </div>
        ) : (
          <textarea
            rows={11}
            value={contentDraft}
            maxLength={25000}
            onChange={(e) => {
              setContentDraft(e.target.value);
              scheduleTextSave(titleDraft, e.target.value);
            }}
            placeholder="Write project notes, meeting highlights, client decisions, or Markdown blocks here..."
            className="w-full rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-5 text-[14.5px] leading-relaxed text-[var(--text-main)] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none"
          />
        )}
      </div>
    </div>
  );
}

export function NotesWorkspace({
  notes,
  projects,
  onCreateNote,
  onPatchNote,
  onDeleteNote,
}: NotesWorkspaceProps) {
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const selectedNote =
    notes.find((n) => n.id === selectedId) ?? notes[0] ?? null;

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) =>
      `${n.title} ${n.content} ${n.projectTitle ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [notes, searchQuery]);

  async function handleNewNote() {
    if (creating) return;
    setCreating(true);
    try {
      const created = await onCreateNote({
        title: 'Untitled Note',
        category: 'general',
      });
      if (created) {
        setSelectedId(created.id);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-5">
      {/* Left Sidebar: Notion Page Directory */}
      <aside className="bento-card flex flex-col justify-between rounded-[28px] p-5 lg:col-span-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold tracking-tight">
              Workspace Pages ({notes.length})
            </h2>
            <button
              type="button"
              disabled={creating}
              onClick={handleNewNote}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 py-1.5 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>New Note</span>
            </button>
          </div>

          <div className="relative mt-3.5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes & checklists…"
              className="bg-subtle w-full rounded-full border border-[var(--border-subtle)] py-2 pr-4 pl-9 text-[13px] placeholder:text-muted focus:border-indigo-500/50 focus:outline-none"
            />
          </div>

          {filteredNotes.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
              <p className="text-[13.5px] font-medium">No notes yet</p>
              <p className="mt-1 text-[12.5px] text-muted">
                Create a Notion-style page for client call notes, scope specs, or
                daily checklists.
              </p>
            </div>
          ) : (
            <ul className="subtle-scrollbar mt-4 max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {filteredNotes.map((note) => {
                const isSelected = selectedNote?.id === note.id;
                const badge = CATEGORY_LABELS[note.category];
                const doneCount = note.checklist.filter((c) => c.done).length;

                return (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(note.id)}
                      className={`w-full rounded-[18px] border p-3.5 text-left transition cursor-pointer ${
                        isSelected
                          ? 'border-indigo-500/55 bg-indigo-500/8 shadow-sm'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 hover:border-indigo-500/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
                          {note.isPinned && (
                            <Pin
                              className="h-3 w-3 text-indigo-500"
                              aria-label="Pinned"
                            />
                          )}
                          <span>{formatUtcShort(note.updatedAtIso)}</span>
                        </div>
                      </div>

                      <p className="mt-2 truncate text-[14.5px] font-semibold">
                        {note.title}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                        {note.projectTitle && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <FolderKanban className="h-3 w-3 text-indigo-500" />
                            <span className="max-w-[140px] truncate">
                              {note.projectTitle}
                            </span>
                          </span>
                        )}
                        {note.checklist.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11.5px]">
                            <CheckSquare className="h-3 w-3" />
                            {doneCount}/{note.checklist.length}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Right Canvas: Calm Notion-Like Document & Checklist Editor */}
      <section className="bento-card rounded-[28px] p-6 sm:p-8 lg:col-span-8">
        {!selectedNote ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-500">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-[20px] font-semibold">
              Capture project notes &amp; checklists
            </h3>
            <p className="mt-1.5 max-w-md text-[14px] text-muted">
              Keep discovery call takeaways, architecture specs, and reusable
              launch checklists right alongside your tasks.
            </p>
            <button
              type="button"
              disabled={creating}
              onClick={handleNewNote}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#18181b] px-5 py-2.5 text-[13.5px] font-semibold text-white dark:bg-white dark:text-[#0b0b0f] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create First Note</span>
            </button>
          </div>
        ) : (
          <NotePageEditor
            key={selectedNote.id}
            note={selectedNote}
            projects={projects}
            onPatchNote={onPatchNote}
            onDeleteNote={onDeleteNote}
          />
        )}
      </section>
    </div>
  );
}
