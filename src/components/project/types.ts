import type {
  BriefDiff,
  BriefSnapshot,
  ContractDeliverable,
  DocumentSection,
  PaymentMilestone,
} from '@/db/schema';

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
  linkType?: 'clarification' | 'contract_approval';
  documentId?: string | null;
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
  integrityStatus?: 'verified' | 'tampered' | 'unsealed';
  createdAt: string;
}

export interface RoomTask {
  id: string;
  title: string;
  status: string;
  estimatedHours: number;
}

export interface RoomDocument {
  id: string;
  docType: 'agreement' | 'proposal' | 'scope_summary';
  title: string;
  subtitle: string | null;
  sectionsJson: DocumentSection[];
  deliverablesJson?: ContractDeliverable[];
  milestonesJson?: PaymentMilestone[];
  disclaimer: string | null;
  signatureDataUrl?: string | null;
  signedByName?: string | null;
  signedByRole?: string | null;
  signedAt?: string | null;
  clientSignatureDataUrl?: string | null;
  clientSignedByName?: string | null;
  clientSignedAt?: string | null;
  clientApprovalToken?: string | null;
  isScopeLocked?: boolean;
  integrityStatus?: 'verified' | 'tampered' | 'unsealed';
  createdAt: string;
}

export type CopilotArtifact =
  | {
      type: 'client_message';
      title: string;
      channel: 'email' | 'whatsapp' | 'chat';
      tone: string;
      subject?: string | null;
      body: string;
    }
  | {
      type: 'document_pdf';
      docId?: string;
      docType: 'agreement' | 'proposal' | 'scope_summary';
      title: string;
      subtitle?: string | null;
      sections: DocumentSection[];
      disclaimer?: string | null;
    }
  | {
      type: 'scope_breakdown';
      title: string;
      summary: string;
      totalHoursRange: string;
      suggestedBudgetRange?: string | null;
      phases: Array<{
        phase: string;
        hours: string;
        deliverables: string[];
      }>;
      warnings?: string[];
    };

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
  leadMemberId?: string | null;
  currentVersion: number;
}
