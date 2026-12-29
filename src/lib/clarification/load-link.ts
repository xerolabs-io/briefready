import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projects,
  workspaces,
  type ClarificationLinkType,
  type ContractDeliverable,
  type DocumentSection,
  type PaymentMilestone,
} from '@/db/schema';
import { annotateDocumentIntegrity } from '@/lib/security/integrity-views';
import { verifyClarificationLink } from '@/lib/security/integrity';
import {
  decryptClarificationLinkFields,
  decryptClarificationQuestionFields,
  decryptProjectDocumentRow,
  decryptProjectFields,
} from '@/lib/security/project-crypto';

export interface PublicClarificationQuestion {
  id: string;
  priorityOrder: number;
  questionText: string;
  whyItMatters: string | null;
  answerText: string | null;
  answerClarity: string;
  answeredAtIso: string | null;
}

export interface PublicContractDocument {
  id: string;
  docType: 'agreement' | 'proposal' | 'scope_summary';
  title: string;
  subtitle: string | null;
  sections: DocumentSection[];
  deliverables: ContractDeliverable[];
  milestones: PaymentMilestone[];
  disclaimer: string | null;
  signatureDataUrl: string | null;
  signedByName: string | null;
  signedByRole: string | null;
  signedAtIso: string | null;
  clientSignatureDataUrl: string | null;
  clientSignedByName: string | null;
  clientSignedAtIso: string | null;
  isScopeLocked: boolean;
  integrityStatus: 'verified' | 'tampered' | 'unsealed';
}

export interface PublicClarificationData {
  token: string;
  linkType: ClarificationLinkType;
  roundNumber: number;
  status: 'active' | 'submitted' | 'expired';
  projectTitle: string;
  projectSummary: string | null;
  clientName: string;
  freelancerName: string;
  introMessage: string;
  clientNote: string | null;
  submittedAtIso: string | null;
  expiresAtIso: string | null;
  questions: PublicClarificationQuestion[];
  contractDocument: PublicContractDocument | null;
}

export type LoadedPublicLink =
  | { state: 'not_found' }
  | { state: 'expired'; data: PublicClarificationData }
  | { state: 'submitted'; data: PublicClarificationData }
  | { state: 'active'; data: PublicClarificationData };

const TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]{12,128}$/;

export function isValidClarificationToken(token: string): boolean {
  return TOKEN_FORMAT_RE.test(token.trim());
}

export function isPublicLinkSealValid(linkRow: {
  id: string;
  projectId: string;
  token: string;
  roundNumber: number;
  introMessage: string;
  integritySig: string | null;
}): boolean {
  return (
    verifyClarificationLink({
      id: linkRow.id,
      projectId: linkRow.projectId,
      token: linkRow.token,
      roundNumber: linkRow.roundNumber,
      introMessage: linkRow.introMessage,
      integritySig: linkRow.integritySig,
    }) === 'verified'
  );
}

export interface RawPublicLinkJoinRow {
  id: string;
  projectId: string;
  workspaceId: string;
  token: string;
  roundNumber: number;
  status: string;
  introMessage: string;
  clientNote: string | null;
  integritySig: string | null;
  submittedAt: Date | null;
  expiresAt: Date | null;
  projectTitle: string;
  projectSummary: string | null;
  clientName: string;
  freelancerName: string | null;
}

export interface RawPublicQuestionRow {
  id: string;
  linkId: string;
  questionText: string;
  whyItMatters: string | null;
  answerText: string | null;
}

export function unwrapPublicLinkRow<TRow extends RawPublicLinkJoinRow>(
  rawRow: TRow,
): TRow {
  const decLink = decryptClarificationLinkFields({
    id: rawRow.id,
    projectId: rawRow.projectId,
    introMessage: rawRow.introMessage,
    clientNote: rawRow.clientNote,
  });

  const decProject = decryptProjectFields({
    id: rawRow.projectId,
    workspaceId: rawRow.workspaceId,
    title: rawRow.projectTitle,
    summary: rawRow.projectSummary,
    clientName: rawRow.clientName,
  });

  return {
    ...rawRow,
    introMessage: decLink.introMessage ?? rawRow.introMessage,
    clientNote: decLink.clientNote ?? null,
    projectTitle: decProject.title ?? rawRow.projectTitle,
    projectSummary: decProject.summary ?? null,
    clientName: decProject.clientName ?? rawRow.clientName,
  };
}

export function unwrapPublicQuestions<TQuestion extends RawPublicQuestionRow>(
  rawQuestions: TQuestion[],
): TQuestion[] {
  return rawQuestions.map((q) => {
    const dec = decryptClarificationQuestionFields({
      id: q.id,
      linkId: q.linkId,
      questionText: q.questionText,
      whyItMatters: q.whyItMatters ?? undefined,
      answerText: q.answerText,
    });
    return {
      ...q,
      questionText: dec.questionText ?? q.questionText,
      whyItMatters: dec.whyItMatters ?? q.whyItMatters,
      answerText: dec.answerText ?? null,
    };
  });
}

export function unwrapPublicLinkProjection<
  TRow extends RawPublicLinkJoinRow,
  TQuestion extends RawPublicQuestionRow,
>(rawRow: TRow, rawQuestions: TQuestion[]): { row: TRow; questions: TQuestion[] } {
  return {
    row: unwrapPublicLinkRow(rawRow),
    questions: unwrapPublicQuestions(rawQuestions),
  };
}

/**
 * Loads a public, no-login client clarification link without exposing private
 * workspace fields or raw internal messages. Automatically transitions past-due
 * active links to `'expired'`.
 */
export async function loadPublicClarificationLink(
  rawToken: string,
): Promise<LoadedPublicLink> {
  const token = rawToken.trim();
  if (!isValidClarificationToken(token)) {
    return { state: 'not_found' };
  }

  const db = getDb();
  const [rawRow] = await db
    .select({
      id: clarificationLinks.id,
      projectId: clarificationLinks.projectId,
      workspaceId: projects.workspaceId,
      linkType: clarificationLinks.linkType,
      documentId: clarificationLinks.documentId,
      token: clarificationLinks.token,
      roundNumber: clarificationLinks.roundNumber,
      status: clarificationLinks.status,
      introMessage: clarificationLinks.introMessage,
      clientNote: clarificationLinks.clientNote,
      integritySig: clarificationLinks.integritySig,
      submittedAt: clarificationLinks.submittedAt,
      expiresAt: clarificationLinks.expiresAt,
      projectTitle: projects.title,
      projectSummary: projects.summary,
      clientName: projects.clientName,
      freelancerName: workspaces.displayName,
    })
    .from(clarificationLinks)
    .innerJoin(projects, eq(clarificationLinks.projectId, projects.id))
    .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
    .where(eq(clarificationLinks.token, token))
    .limit(1);

  if (!rawRow || rawRow.status === 'draft') {
    return { state: 'not_found' };
  }

  const row = unwrapPublicLinkRow(rawRow);

  if (!isPublicLinkSealValid(row)) {
    console.error(`Clarification link ${row.id} failed integrity check.`);
    return { state: 'not_found' };
  }

  const now = new Date();
  let resolvedStatus = row.status as 'active' | 'submitted' | 'expired';

  if (
    resolvedStatus === 'active' &&
    row.expiresAt &&
    row.expiresAt.getTime() < now.getTime()
  ) {
    await db
      .update(clarificationLinks)
      .set({ status: 'expired' })
      .where(
        and(
          eq(clarificationLinks.id, row.id),
          eq(clarificationLinks.status, 'active'),
        ),
      );
    resolvedStatus = 'expired';
  }

  const resolvedLinkType: ClarificationLinkType =
    row.linkType === 'contract_approval' ? 'contract_approval' : 'clarification';

  if (resolvedStatus === 'expired') {
    return {
      state: 'expired',
      data: {
        token: row.token,
        linkType: resolvedLinkType,
        roundNumber: row.roundNumber,
        status: 'expired',
        introMessage: '',
        clientNote: null,
        submittedAtIso: null,
        expiresAtIso: row.expiresAt ? row.expiresAt.toISOString() : null,
        projectTitle: row.projectTitle,
        projectSummary: null,
        clientName: row.clientName,
        freelancerName: row.freelancerName,
        questions: [],
        contractDocument: null,
      },
    };
  }

  let contractDocument: PublicContractDocument | null = null;
  if (resolvedLinkType === 'contract_approval') {
    if (!row.documentId) {
      return { state: 'not_found' };
    }
    const [rawDoc] = await db
      .select()
      .from(projectDocuments)
      .where(eq(projectDocuments.id, row.documentId))
      .limit(1);

    if (!rawDoc || rawDoc.projectId !== row.projectId) {
      return { state: 'not_found' };
    }

    const decDoc = annotateDocumentIntegrity(decryptProjectDocumentRow(rawDoc));
    contractDocument = {
      id: decDoc.id,
      docType: decDoc.docType as PublicContractDocument['docType'],
      title: decDoc.title,
      subtitle: decDoc.subtitle,
      sections: decDoc.sectionsJson,
      deliverables: Array.isArray(decDoc.deliverablesJson)
        ? decDoc.deliverablesJson
        : [],
      milestones: Array.isArray(decDoc.milestonesJson)
        ? decDoc.milestonesJson
        : [],
      disclaimer: decDoc.disclaimer,
      signatureDataUrl: decDoc.signatureDataUrl ?? null,
      signedByName: decDoc.signedByName ?? null,
      signedByRole: decDoc.signedByRole ?? null,
      signedAtIso: decDoc.signedAt ? decDoc.signedAt.toISOString() : null,
      clientSignatureDataUrl: decDoc.clientSignatureDataUrl ?? null,
      clientSignedByName: decDoc.clientSignedByName ?? null,
      clientSignedAtIso: decDoc.clientSignedAt
        ? decDoc.clientSignedAt.toISOString()
        : null,
      isScopeLocked: Boolean(decDoc.isScopeLocked),
      integrityStatus: decDoc.integrityStatus,
    };
  }

  const rawQuestions =
    resolvedLinkType === 'clarification'
      ? await db
          .select({
            id: clarificationQuestions.id,
            linkId: clarificationQuestions.linkId,
            priorityOrder: clarificationQuestions.priorityOrder,
            questionText: clarificationQuestions.questionText,
            whyItMatters: clarificationQuestions.whyItMatters,
            answerText: clarificationQuestions.answerText,
            answerClarity: clarificationQuestions.answerClarity,
            answeredAt: clarificationQuestions.answeredAt,
          })
          .from(clarificationQuestions)
          .where(eq(clarificationQuestions.linkId, row.id))
          .orderBy(asc(clarificationQuestions.priorityOrder))
      : [];

  const questions = unwrapPublicQuestions(rawQuestions);

  const data: PublicClarificationData = {
    token: row.token,
    linkType: resolvedLinkType,
    roundNumber: row.roundNumber,
    status: resolvedStatus,
    projectTitle: row.projectTitle,
    projectSummary: row.projectSummary,
    clientName: row.clientName,
    freelancerName: row.freelancerName ?? 'Freelancer',
    introMessage: row.introMessage,
    clientNote: row.clientNote,
    submittedAtIso: row.submittedAt ? row.submittedAt.toISOString() : null,
    expiresAtIso: row.expiresAt ? row.expiresAt.toISOString() : null,
    questions: questions.map((q) => ({
      id: q.id,
      priorityOrder: q.priorityOrder,
      questionText: q.questionText,
      whyItMatters: q.whyItMatters,
      answerText: q.answerText,
      answerClarity: q.answerClarity,
      answeredAtIso: q.answeredAt ? q.answeredAt.toISOString() : null,
    })),
    contractDocument,
  };

  return {
    state: resolvedStatus,
    data,
  };
}
