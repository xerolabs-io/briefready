export type TaskStatus = 'ready_to_start' | 'blocked_waiting_on_client' | 'done';
export type TaskPriority = 'urgent' | 'high' | 'normal' | 'low';
export type NoteCategory = 'general' | 'meeting' | 'spec' | 'checklist';

export interface TaskChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface WorkspaceTaskRow {
  id: string;
  projectId: string | null;
  projectTitle: string;
  briefItemId: string | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  estimatedHours: number;
  dueDateIso: string | null;
  assigneeMemberId: string | null;
  notes: string;
  checklist: TaskChecklistItem[];
  position: number;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface WorkspaceNoteRow {
  id: string;
  projectId: string | null;
  projectTitle: string | null;
  title: string;
  category: NoteCategory;
  content: string;
  checklist: TaskChecklistItem[];
  isPinned: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TaskProjectOption {
  id: string;
  title: string;
  clientName: string;
  triageStatus: string;
  isCommitted: boolean;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  leadMemberId: string | null;
  activeLinkToken: string | null;
}
