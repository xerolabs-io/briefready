export interface DashboardProjectSummary {
  id: string;
  title: string;
  clientName: string;
  triageStatus: string;
  riskLevel: string;
  priorityScore: number;
  deadlineText: string;
  budgetText: string;
  estimatedHoursMin: number | null;
  estimatedHoursMax: number | null;
  isCommitted: boolean;
  leadMemberId?: string | null;
  confirmedCount: number;
  unresolvedCount: number;
  activeLinkToken: string | null;
  activeLinkQuestionCount: number;
  updatedAtIso: string;
}

export interface DashboardActivityItem {
  id: string;
  projectId: string | null;
  eventType: string;
  title: string;
  detail: string | null;
  createdAtIso: string;
  isUrgent?: boolean;
  overdueHours?: number | null;
  linkToken?: string | null;
  clientName?: string | null;
  projectTitle?: string | null;
}

export interface DashboardTaskItem {
  id: string;
  projectId: string | null;
  projectTitle: string;
  title: string;
  status: 'ready_to_start' | 'blocked_waiting_on_client' | 'done';
  estimatedHours: number;
  assigneeMemberId?: string | null;
  dueDateIso: string | null;
}

export interface DashboardClientReply {
  linkId: string;
  projectId: string;
  projectTitle: string;
  clientName: string;
  clientNote: string | null;
  submittedAtIso: string;
  answers: Array<{
    id: string;
    questionText: string;
    answerText: string | null;
    answerClarity: string;
  }>;
}
