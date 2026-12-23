import type { BriefDiff, BriefSnapshot } from '@/db/schema';

export interface RoomItem {
  id: string;
  category: string;
  fieldKey: string | null;
  label: string;
  value: string;
  status: 'confirmed' | 'unclear' | 'missing';
  verbatimQuote: string | null;
  quoteStart: number | null;
  quoteEnd: number | null;
  isLockedByFreelancer: boolean;
}

export interface RoomQuestion {
  id: string;
  priorityOrder: number;
  questionText: string;
  whyItMatters: string | null;
  answerText: string | null;
  answerClarity: string;
  answeredAt: string | null;
}

export interface RoomLink {
  id: string;
  token: string;
  roundNumber: number;
  status: string;
  introMessage: string;
  clientNote: string | null;
  submittedAt: string | null;
  questions: RoomQuestion[];
}

export interface RoomVersion {
  id: string;
  versionNumber: number;
  sourceType: string;
  snapshotJson: BriefSnapshot;
  diffJson: BriefDiff | null;
  createdAt: string;
}

export interface RoomTask {
  id: string;
  title: string;
  status: string;
  estimatedHours: number;
}

export interface RoomMessage {
  id: string;
  role: string;
  messageKind: string;
  content: string;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface RoomProject {
  id: string;
  title: string;
  clientName: string;
  rawMessage: string;
  triageStatus: string;
  riskLevel: string;
  priorityScore: number;
  summary: string | null;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  currentVersion: number;
}
