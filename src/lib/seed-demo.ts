import { eq } from 'drizzle-orm';
import { getDb, type DbClient } from '@/db';
import {
  activityEvents,
  briefItems,
  briefVersions,
  clarificationLinks,
  clarificationQuestions,
  projectDocuments,
  projectMessages,
  projects,
  tasks,
  workspaceInvites,
  workspaceMembers,
  workspaceNotes,
  type BriefSnapshot,
} from '@/db/schema';
import { newClarificationToken, newId } from '@/lib/ids';
import {
  signBriefVersion,
  signClarificationLink,
  signProjectDocument,
} from '@/lib/security/integrity';
import {
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectDocumentFields,
  encryptProjectFields,
  encryptProjectMessageFields,
} from '@/lib/security/project-crypto';

function encryptSeedItems<
  T extends {
    id: string;
    projectId: string;
    label: string;
    value: string;
    verbatimQuote: string | null;
  },
>(rows: T[]): T[] {
  return rows.map((row) => ({
    ...row,
    ...encryptBriefItemFields(row.id, row.projectId, {
      label: row.label,
      value: row.value,
      verbatimQuote: row.verbatimQuote,
    }),
  }));
}

function encryptSeedQuestions<
  T extends {
    id: string;
    linkId: string;
    questionText: string;
    whyItMatters?: string | null;
    answerText?: string | null;
  },
>(rows: T[]): T[] {
  return rows.map((row) => ({
    ...row,
    ...encryptClarificationQuestionFields(row.id, row.linkId, {
      questionText: row.questionText,
      whyItMatters: row.whyItMatters ?? null,
      answerText: row.answerText ?? null,
    }),
  }));
}

function locateQuote(
  rawMessage: string,
  quote: string,
): { verbatimQuote: string; quoteStart: number; quoteEnd: number } {
  const start = rawMessage.indexOf(quote);
  if (start === -1) {
    return { verbatimQuote: quote, quoteStart: 0, quoteEnd: 0 };
  }
  return {
    verbatimQuote: quote,
    quoteStart: start,
    quoteEnd: start + quote.length,
  };
}

/**
 * Populates a demo workspace with 3 realistic client projects covering every
 * state in the BriefReady workflow:
 * 1) High-Risk Vague Brief
 * 2) Waiting on Client Reply (live /q/<token> link ready to test)
 * 3) Ready to Build (confirmed scope + tasks + v1->v2 diff)
 */
export async function seedDemoWorkspaceProjects(
  workspaceId: string,
  executor?: DbClient,
): Promise<void> {
  const db = executor ?? getDb();

  await db.transaction(async (tx) => {
    await tx.delete(activityEvents).where(eq(activityEvents.workspaceId, workspaceId));
    await tx.delete(workspaceNotes).where(eq(workspaceNotes.workspaceId, workspaceId));
    await tx.delete(tasks).where(eq(tasks.workspaceId, workspaceId));
    await tx.delete(projects).where(eq(projects.workspaceId, workspaceId));
    await tx.delete(workspaceInvites).where(eq(workspaceInvites.workspaceId, workspaceId));
    await tx.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));

    const demoOwnerMemberId = newId();
    const demoAdminMemberId = newId();
    const demoMemberId = newId();

    await tx.insert(workspaceMembers).values([
      {
        id: demoOwnerMemberId,
        workspaceId,
        clerkUserId: null,
        displayName: 'You · Agency Lead',
        email: 'owner@demo.briefready.app',
        role: 'owner',
        specialty: 'Agency Lead',
        weeklyCapacityHours: 40,
        status: 'active',
        isSampleSeat: false,
      },
      {
        id: demoAdminMemberId,
        workspaceId,
        clerkUserId: null,
        displayName: 'Ananya Rao',
        email: 'ananya@demo-studio.example',
        role: 'admin',
        specialty: 'Designer',
        weeklyCapacityHours: 32,
        status: 'active',
        isSampleSeat: true,
      },
      {
        id: demoMemberId,
        workspaceId,
        clerkUserId: null,
        displayName: 'Kabir Sen',
        email: 'kabir@demo-studio.example',
        role: 'member',
        specialty: 'Developer',
        weeklyCapacityHours: 24,
        status: 'active',
        isSampleSeat: true,
      },
    ]);

    const now = new Date();
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60 * 1000);
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000);
    const daysFromNow = (d: number) =>
      new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

    // -----------------------------------------------------------------------
    // Project 1: High-Risk Vague Brief
    // -----------------------------------------------------------------------
    const p1Id = newId();
    const p1Raw =
      'Hey! Need a modern responsive website with client login, admin dashboard, and Stripe payment integration built ASAP. Budget is tight (~$400) so let us launch by this Friday. We will figure out the logo and page copy later.';

    await tx.insert(projects).values({
      id: p1Id,
      workspaceId,
      ...encryptProjectFields(p1Id, workspaceId, {
        title: 'Modern Business Site + Payments',
        clientName: 'Aarav Mehta (Northstar Retail)',
        rawMessage: p1Raw,
        summary:
          'Client wants a responsive web app with authentication, admin dashboard, and Stripe billing, but core scope, copy ownership, and timeline feasibility remain unresolved.',
        deadlineText: 'Unclear ("ASAP" / "by this Friday")',
        budgetText: '~$400 (conflicts with full-stack scope)',
      }),
      sourceChannel: 'demo',
      triageStatus: 'needs_reply',
      riskLevel: 'high',
      priorityScore: 94,
      estimatedHoursMin: 28,
      estimatedHoursMax: 40,
      isCommitted: false,
      currentVersion: 1,
      lastAnalyzedAt: now,
    });

    const p1Items = [
      {
        id: newId(),
        projectId: p1Id,
        category: 'deliverable',
        fieldKey: 'auth_and_dashboard',
        label: 'Client Login & Admin Dashboard',
        value: 'Client login + admin dashboard requested',
        status: 'confirmed' as const,
        ...locateQuote(p1Raw, 'client login, admin dashboard'),
        sortOrder: 1,
      },
      {
        id: newId(),
        projectId: p1Id,
        category: 'deliverable',
        fieldKey: 'payments',
        label: 'Stripe Payment Integration',
        value: 'Stripe payment integration',
        status: 'confirmed' as const,
        ...locateQuote(p1Raw, 'Stripe payment integration'),
        sortOrder: 2,
      },
      {
        id: newId(),
        projectId: p1Id,
        category: 'vague_term',
        fieldKey: 'deadline',
        label: 'Launch Deadline',
        value: 'To be confirmed (vague urgency: ASAP / this Friday)',
        status: 'unclear' as const,
        ...locateQuote(p1Raw, 'built ASAP'),
        sortOrder: 3,
      },
      {
        id: newId(),
        projectId: p1Id,
        category: 'contradiction',
        fieldKey: 'budget_scope_conflict',
        label: 'Scope vs. Budget & Timeline Contradiction',
        value: 'Full auth + dashboard + Stripe in 4 days for ~$400',
        status: 'unclear' as const,
        ...locateQuote(p1Raw, 'Budget is tight (~$400) so let us launch by this Friday'),
        sortOrder: 4,
      },
      {
        id: newId(),
        projectId: p1Id,
        category: 'missing_info',
        fieldKey: 'content_owner',
        label: 'Brand Assets & Page Copy Owner',
        value: 'To be confirmed',
        status: 'missing' as const,
        ...locateQuote(p1Raw, 'figure out the logo and page copy later'),
        sortOrder: 5,
      },
      {
        id: newId(),
        projectId: p1Id,
        category: 'missing_info',
        fieldKey: 'pages_and_roles',
        label: 'Exact Page List & Admin Permissions',
        value: 'To be confirmed',
        status: 'missing' as const,
        verbatimQuote: null,
        quoteStart: null,
        quoteEnd: null,
        sortOrder: 6,
      },
    ];

    await tx.insert(briefItems).values(encryptSeedItems(p1Items));

    const p1Snapshot: BriefSnapshot = {
      summary:
        'Client wants a responsive web app with authentication, admin dashboard, and Stripe billing, but core scope, copy ownership, and timeline feasibility remain unresolved.',
      deadlineText: 'Unclear ("ASAP" / "by this Friday")',
      budgetText: '~$400 (conflicts with full-stack scope)',
      estimatedHoursMin: 28,
      estimatedHoursMax: 40,
      items: p1Items.map((i) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status,
        verbatimQuote: i.verbatimQuote,
      })),
    };

    const p1VerId = newId();
    await tx.insert(briefVersions).values({
      id: p1VerId,
      projectId: p1Id,
      versionNumber: 1,
      sourceType: 'seed',
      snapshotJson: encryptBriefVersionFields(p1VerId, p1Id, {
        snapshotJson: p1Snapshot,
      }).snapshotJson as BriefSnapshot,
      diffJson: null,
      integritySig: signBriefVersion({
        projectId: p1Id,
        versionNumber: 1,
        sourceType: 'seed',
        snapshotJson: p1Snapshot,
        diffJson: null,
      }),
    });

    await tx.insert(tasks).values([
      {
        id: newId(),
        workspaceId,
        projectId: p1Id,
        briefItemId: p1Items[2].id,
        title: 'Confirm realistic launch date & MVP scope before quoting',
        status: 'blocked_waiting_on_client',
        assigneeMemberId: demoOwnerMemberId,
        estimatedHours: 1,
        dueDate: daysFromNow(1),
        position: 1,
      },
      {
        id: newId(),
        workspaceId,
        projectId: p1Id,
        briefItemId: p1Items[4].id,
        title: 'Clarify who supplies logo, copy, and page list',
        status: 'blocked_waiting_on_client',
        estimatedHours: 1,
        dueDate: daysFromNow(1),
        position: 2,
      },
    ]);

    const p1LinkId = newId();
    const p1Token = newClarificationToken();
    const p1Intro =
      'Hi Aarav — thanks for reaching out about the Northstar Retail site! Before I lock in a quote and schedule, could you clarify a few quick details so we stay realistic on budget and launch?';
    await tx.insert(clarificationLinks).values({
      id: p1LinkId,
      projectId: p1Id,
      token: p1Token,
      roundNumber: 1,
      status: 'draft',
      ...encryptClarificationLinkFields(p1LinkId, p1Id, {
        introMessage: p1Intro,
      }),
      integritySig: signClarificationLink({
        id: p1LinkId,
        projectId: p1Id,
        token: p1Token,
        roundNumber: 1,
        introMessage: p1Intro,
      }),
      expiresAt: daysFromNow(7),
    });

    await tx.insert(clarificationQuestions).values(
      encryptSeedQuestions([
        {
          id: newId(),
          linkId: p1LinkId,
          briefItemId: p1Items[3].id,
          priorityOrder: 1,
          questionText:
            'Building client login, admin dashboard, and Stripe integration typically takes 28–40 hours. Should we launch a simpler phase-1 scope within $400, or adjust the budget and target date?',
          whyItMatters:
            'Resolves the scope vs. budget contradiction before starting build work.',
        },
        {
          id: newId(),
          linkId: p1LinkId,
          briefItemId: p1Items[2].id,
          priorityOrder: 2,
          questionText:
            'What target launch date works if we phase the login and dashboard after the core site goes live?',
          whyItMatters: 'Replaces "ASAP / this Friday" with an achievable milestone.',
        },
        {
          id: newId(),
          linkId: p1LinkId,
          briefItemId: p1Items[4].id,
          priorityOrder: 3,
          questionText:
            'Who will provide the final logo files and page copy, and when will they be ready?',
          whyItMatters: 'Prevents stalling mid-build waiting for branding and text.',
        },
        {
          id: newId(),
          linkId: p1LinkId,
          briefItemId: p1Items[5].id,
          priorityOrder: 4,
          questionText:
            'Which exact pages do you need at launch and what actions should admins perform in the dashboard?',
          whyItMatters: 'Prevents open-ended page and feature expansion later.',
        },
      ]),
    );

    // -----------------------------------------------------------------------
    // Project 2: Waiting on Client Reply (Active /q/<token> link)
    // -----------------------------------------------------------------------
    const p2Id = newId();
    const p2Raw =
      'Hi! We need a high-converting SaaS landing page and waitlist signup form in Next.js with PostHog tracking before our Product Hunt launch. Can you also suggest pricing tiers? Need it soonish.';

    await tx.insert(projects).values({
      id: p2Id,
      workspaceId,
      ...encryptProjectFields(p2Id, workspaceId, {
        title: 'SaaS Landing + Waitlist Funnel',
        clientName: 'Elena Vance (PulseOps)',
        rawMessage: p2Raw,
        summary:
          'Next.js SaaS landing page with waitlist capture and PostHog events. Awaiting client reply on exact launch date, copy source, and tier details.',
        deadlineText: 'To be confirmed ("before our Product Hunt launch")',
        budgetText: 'To be confirmed',
      }),
      sourceChannel: 'demo',
      triageStatus: 'needs_reply',
      riskLevel: 'medium',
      priorityScore: 68,
      estimatedHoursMin: 10,
      estimatedHoursMax: 14,
      isCommitted: false,
      currentVersion: 1,
      lastAnalyzedAt: now,
    });

    const p2Items = [
      {
        id: newId(),
        projectId: p2Id,
        category: 'deliverable',
        fieldKey: 'landing_waitlist',
        label: 'Next.js Landing Page & Waitlist Form',
        value: 'SaaS landing page + waitlist signup form in Next.js',
        status: 'confirmed' as const,
        ...locateQuote(p2Raw, 'SaaS landing page and waitlist signup form in Next.js'),
        sortOrder: 1,
      },
      {
        id: newId(),
        projectId: p2Id,
        category: 'deliverable',
        fieldKey: 'analytics',
        label: 'PostHog Event Tracking',
        value: 'PostHog tracking setup',
        status: 'confirmed' as const,
        ...locateQuote(p2Raw, 'PostHog tracking'),
        sortOrder: 2,
      },
      {
        id: newId(),
        projectId: p2Id,
        category: 'vague_term',
        fieldKey: 'deadline',
        label: 'Product Hunt Launch Date',
        value: 'To be confirmed',
        status: 'unclear' as const,
        ...locateQuote(p2Raw, 'Need it soonish'),
        sortOrder: 3,
      },
      {
        id: newId(),
        projectId: p2Id,
        category: 'missing_info',
        fieldKey: 'pricing_tiers',
        label: 'Pricing Tiers & Final Copy',
        value: 'To be confirmed',
        status: 'missing' as const,
        ...locateQuote(p2Raw, 'suggest pricing tiers'),
        sortOrder: 4,
      },
      {
        id: newId(),
        projectId: p2Id,
        category: 'missing_info',
        fieldKey: 'budget',
        label: 'Approved Project Budget',
        value: 'To be confirmed',
        status: 'missing' as const,
        verbatimQuote: null,
        quoteStart: null,
        quoteEnd: null,
        sortOrder: 5,
      },
    ];

    await tx.insert(briefItems).values(encryptSeedItems(p2Items));

    const p2Snapshot: BriefSnapshot = {
      summary:
        'Next.js SaaS landing page with waitlist capture and PostHog events. Awaiting client reply on exact launch date, copy source, and tier details.',
      deadlineText: 'To be confirmed ("before our Product Hunt launch")',
      budgetText: 'To be confirmed',
      estimatedHoursMin: 10,
      estimatedHoursMax: 14,
      items: p2Items.map((i) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status,
        verbatimQuote: i.verbatimQuote,
      })),
    };

    const p2VerId = newId();
    await tx.insert(briefVersions).values({
      id: p2VerId,
      projectId: p2Id,
      versionNumber: 1,
      sourceType: 'seed',
      snapshotJson: encryptBriefVersionFields(p2VerId, p2Id, {
        snapshotJson: p2Snapshot,
      }).snapshotJson as BriefSnapshot,
      diffJson: null,
      integritySig: signBriefVersion({
        projectId: p2Id,
        versionNumber: 1,
        sourceType: 'seed',
        snapshotJson: p2Snapshot,
        diffJson: null,
      }),
    });

    const p2Token = newClarificationToken();
    const p2LinkId = newId();
    const p2Intro =
      'Hi Elena — thanks for sharing the PulseOps brief! To lock scope and hit your Product Hunt window without guesswork, could you answer these 4 quick questions?';
    await tx.insert(clarificationLinks).values({
      id: p2LinkId,
      projectId: p2Id,
      token: p2Token,
      roundNumber: 1,
      status: 'active',
      ...encryptClarificationLinkFields(p2LinkId, p2Id, {
        introMessage: p2Intro,
      }),
      integritySig: signClarificationLink({
        id: p2LinkId,
        projectId: p2Id,
        token: p2Token,
        roundNumber: 1,
        introMessage: p2Intro,
      }),
      activatedAt: hoursAgo(53),
      createdAt: hoursAgo(53),
      expiresAt: daysFromNow(7),
    });

    await tx.insert(clarificationQuestions).values(
      encryptSeedQuestions([
        {
          id: newId(),
          linkId: p2LinkId,
          briefItemId: p2Items[2].id,
          priorityOrder: 1,
          questionText:
            'What exact calendar date is your Product Hunt launch, and when do you need staging ready for review?',
          whyItMatters: 'Turns "soonish" into a locked milestone schedule.',
        },
        {
          id: newId(),
          linkId: p2LinkId,
          briefItemId: p2Items[3].id,
          priorityOrder: 2,
          questionText:
            'Will your team provide final landing copy and pricing tier numbers, or should copywriting be scoped separately?',
          whyItMatters: 'Prevents launch delays waiting on unfinished messaging.',
        },
        {
          id: newId(),
          linkId: p2LinkId,
          briefItemId: p2Items[4].id,
          priorityOrder: 3,
          questionText:
            'What is your approved budget range for this initial landing + waitlist release?',
          whyItMatters: 'Aligns polish level and custom animations with budget.',
        },
        {
          id: newId(),
          linkId: p2LinkId,
          briefItemId: p2Items[0].id,
          priorityOrder: 4,
          questionText:
            'Where should waitlist signups be stored (e.g., Resend audience, Postgres, or CSV export)?',
          whyItMatters: 'Avoids rework on the signup backend after UI approval.',
        },
      ]),
    );

    await tx.insert(tasks).values([
      {
        id: newId(),
        workspaceId,
        projectId: p2Id,
        briefItemId: p2Items[0].id,
        title: 'Scaffold Next.js landing layout & waitlist section',
        status: 'ready_to_start',
        priority: 'high',
        assigneeMemberId: demoMemberId,
        estimatedHours: 14,
        dueDate: daysFromNow(3),
        notes: 'Use existing Tailwind Bento tokens; keep waitlist email capture lightweight until PostHog event taxonomy is finalized.',
        checklistJson: [
          { id: newId(), text: 'Set up hero + waitlist email capture UI', done: true },
          { id: newId(), text: 'Wire API route & confirmation state', done: false },
          { id: newId(), text: 'Connect PostHog funnel event on signup', done: false },
        ],
        position: 1,
      },
      {
        id: newId(),
        workspaceId,
        projectId: p2Id,
        briefItemId: p2Items[3].id,
        title: 'Finalize pricing section & PostHog funnel events (waiting on client)',
        status: 'blocked_waiting_on_client',
        priority: 'normal',
        assigneeMemberId: demoMemberId,
        estimatedHours: 12,
        dueDate: daysFromNow(5),
        notes: 'Blocked until Elena confirms final tier prices and copy ownership via her clarification link.',
        checklistJson: [
          { id: newId(), text: 'Verify Starter / Pro / Enterprise tier pricing', done: false },
          { id: newId(), text: 'Map PostHog conversion event names', done: false },
        ],
        position: 2,
      },
    ]);

    // -----------------------------------------------------------------------
    // Project 3: Ready to Build (Confirmed Scope + v2 Diff + Committed Hours)
    // -----------------------------------------------------------------------
    const p3Id = newId();
    const p3Raw =
      'Looking for an audit and speed fix on our Shopify checkout extension + product page Core Web Vitals. Target completion is Jan 12, fixed budget $1,200. Staging store access and Figma specs are ready today.';

    await tx.insert(projects).values({
      id: p3Id,
      workspaceId,
      ...encryptProjectFields(p3Id, workspaceId, {
        title: 'Checkout Speed & CWV Optimization',
        clientName: 'Marcus Chen (Kuro Gear)',
        rawMessage: p3Raw,
        summary:
          'Confirmed scope to optimize Shopify checkout extension and product-page LCP/INP. Fixed $1,200 budget, staging & Figma provided, delivery locked for Jan 12.',
        deadlineText: 'Jan 12 (Confirmed)',
        budgetText: '$1,200 fixed (Confirmed)',
      }),
      sourceChannel: 'demo',
      triageStatus: 'ready_to_build',
      riskLevel: 'low',
      priorityScore: 24,
      estimatedHoursMin: 14,
      estimatedHoursMax: 16,
      isCommitted: true,
      leadMemberId: demoAdminMemberId,
      currentVersion: 2,
      lastAnalyzedAt: now,
    });

    const p3Items = [
      {
        id: newId(),
        projectId: p3Id,
        category: 'deliverable',
        fieldKey: 'cwv_optimization',
        label: 'Checkout Extension & Product Page CWV Fix',
        value: 'Audit & optimize LCP/INP on Shopify product + checkout extension',
        status: 'confirmed' as const,
        ...locateQuote(p3Raw, 'audit and speed fix on our Shopify checkout extension + product page Core Web Vitals'),
        resolvedInVersion: 1,
        sortOrder: 1,
      },
      {
        id: newId(),
        projectId: p3Id,
        category: 'constraint',
        fieldKey: 'deadline',
        label: 'Delivery Deadline',
        value: 'Jan 12',
        status: 'confirmed' as const,
        ...locateQuote(p3Raw, 'Target completion is Jan 12'),
        resolvedInVersion: 2,
        sortOrder: 2,
      },
      {
        id: newId(),
        projectId: p3Id,
        category: 'constraint',
        fieldKey: 'budget',
        label: 'Fixed Budget',
        value: '$1,200 fixed',
        status: 'confirmed' as const,
        ...locateQuote(p3Raw, 'fixed budget $1,200'),
        resolvedInVersion: 1,
        sortOrder: 3,
      },
      {
        id: newId(),
        projectId: p3Id,
        category: 'constraint',
        fieldKey: 'assets',
        label: 'Staging & Figma Access',
        value: 'Provided by client immediately',
        status: 'confirmed' as const,
        ...locateQuote(p3Raw, 'Staging store access and Figma specs are ready today'),
        resolvedInVersion: 2,
        sortOrder: 4,
      },
    ];

    await tx.insert(briefItems).values(encryptSeedItems(p3Items));

    const p3Snap1: BriefSnapshot = {
      summary: 'Initial brief pending deadline and staging access confirmation.',
      deadlineText: 'To be confirmed',
      budgetText: '$1,200 fixed (Confirmed)',
      estimatedHoursMin: 14,
      estimatedHoursMax: 16,
      items: p3Items.map((i, idx) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: idx === 1 || idx === 3 ? 'To be confirmed' : i.value,
        status: idx === 1 || idx === 3 ? ('missing' as const) : ('confirmed' as const),
        verbatimQuote: i.verbatimQuote,
      })),
    };
    const p3Snap2: BriefSnapshot = {
      summary:
        'Confirmed scope to optimize Shopify checkout extension and product-page LCP/INP. Fixed $1,200 budget, staging & Figma provided, delivery locked for Jan 12.',
      deadlineText: 'Jan 12 (Confirmed)',
      budgetText: '$1,200 fixed (Confirmed)',
      estimatedHoursMin: 14,
      estimatedHoursMax: 16,
      items: p3Items.map((i) => ({
        id: i.id,
        category: i.category,
        fieldKey: i.fieldKey,
        label: i.label,
        value: i.value,
        status: i.status,
        verbatimQuote: i.verbatimQuote,
      })),
    };
    const p3Diff2 = {
      flippedToConfirmed: [
        {
          itemId: p3Items[1].id,
          label: 'Delivery Deadline',
          previousValue: 'To be confirmed',
          newValue: 'Jan 12',
        },
        {
          itemId: p3Items[3].id,
          label: 'Staging & Figma Access',
          previousValue: 'To be confirmed',
          newValue: 'Provided by client immediately',
        },
      ],
      added: [],
      changed: [],
      dropped: [],
    };

    const p3V1Id = newId();
    const p3V2Id = newId();
    const encV1 = encryptBriefVersionFields(p3V1Id, p3Id, {
      snapshotJson: p3Snap1,
    });
    const encV2 = encryptBriefVersionFields(p3V2Id, p3Id, {
      snapshotJson: p3Snap2,
      diffJson: p3Diff2,
    });

    await tx.insert(briefVersions).values([
      {
        id: p3V1Id,
        projectId: p3Id,
        versionNumber: 1,
        sourceType: 'initial_analysis',
        snapshotJson: encV1.snapshotJson as BriefSnapshot,
        diffJson: null,
        integritySig: signBriefVersion({
          projectId: p3Id,
          versionNumber: 1,
          sourceType: 'initial_analysis',
          snapshotJson: p3Snap1,
          diffJson: null,
        }),
      },
      {
        id: p3V2Id,
        projectId: p3Id,
        versionNumber: 2,
        sourceType: 'client_link_reply',
        snapshotJson: encV2.snapshotJson as BriefSnapshot,
        diffJson: encV2.diffJson as typeof p3Diff2,
        integritySig: signBriefVersion({
          projectId: p3Id,
          versionNumber: 2,
          sourceType: 'client_link_reply',
          snapshotJson: p3Snap2,
          diffJson: p3Diff2,
        }),
      },
    ]);

    await tx.insert(tasks).values([
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        briefItemId: p3Items[0].id,
        title: 'Run baseline Lighthouse & Web Vitals trace on staging',
        status: 'done',
        assigneeMemberId: demoOwnerMemberId,
        estimatedHours: 3,
        dueDate: daysFromNow(1),
        position: 1,
      },
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        briefItemId: p3Items[0].id,
        title: 'Eliminate render-blocking scripts & optimize hero LCP image',
        status: 'ready_to_start',
        priority: 'urgent',
        assigneeMemberId: demoAdminMemberId,
        estimatedHours: 6,
        dueDate: daysFromNow(4),
        notes: 'Baseline LCP is 4.2s on mobile 4G. Preload hero media and defer third-party Shopify chat widgets until interaction.',
        checklistJson: [
          { id: newId(), text: 'Preload hero LCP image with fetchpriority=high', done: true },
          { id: newId(), text: 'Defer non-critical app embeds in theme.liquid', done: false },
          { id: newId(), text: 'Re-run Lighthouse verify target < 2.2s LCP', done: false },
        ],
        position: 2,
      },
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        briefItemId: p3Items[0].id,
        title: 'Profile checkout extension bundle & ship before/after report',
        status: 'ready_to_start',
        priority: 'high',
        assigneeMemberId: demoMemberId,
        estimatedHours: 5,
        dueDate: daysFromNow(6),
        notes: 'Bundle size trace + summary deck to attach when handing off before Jan 12 promo.',
        position: 3,
      },
    ]);

    const p3LinkId = newId();
    const p3Token = newClarificationToken();
    const p3Intro =
      'Hi Marcus — could you confirm your target completion date and staging/Figma access timing so we can lock the build window?';
    await tx.insert(clarificationLinks).values({
      id: p3LinkId,
      projectId: p3Id,
      token: p3Token,
      roundNumber: 1,
      status: 'submitted',
      ...encryptClarificationLinkFields(p3LinkId, p3Id, {
        introMessage: p3Intro,
        clientNote: 'Both confirmed — excited to start!',
      }),
      integritySig: signClarificationLink({
        id: p3LinkId,
        projectId: p3Id,
        token: p3Token,
        roundNumber: 1,
        introMessage: p3Intro,
      }),
      submittedAt: minutesAgo(35),
      expiresAt: daysFromNow(7),
    });

    await tx.insert(clarificationQuestions).values(
      encryptSeedQuestions([
        {
          id: newId(),
          linkId: p3LinkId,
          briefItemId: p3Items[1].id,
          priorityOrder: 1,
          questionText: 'What exact calendar date should optimization go live?',
          whyItMatters: 'Prevents milestone drift around campaign traffic.',
          answerText: 'Target completion is Jan 12 before our promo newsletter.',
          answerClarity: 'confirmed',
          answeredAt: minutesAgo(35),
        },
        {
          id: newId(),
          linkId: p3LinkId,
          briefItemId: p3Items[3].id,
          priorityOrder: 2,
          questionText: 'When will Shopify staging credentials and Figma specs be ready?',
          whyItMatters: 'Avoids blocked engineering days waiting on store access.',
          answerText: 'Staging store access and Figma specs are ready today.',
          answerClarity: 'confirmed',
          answeredAt: minutesAgo(35),
        },
      ]),
    );

    const p3DocId = newId();
    const p3DocTitle = 'Checkout Speed & CWV Optimization — Scope Agreement';
    const p3DocSubtitle = 'Prepared for Marcus Chen (Kuro Gear)';
    const p3DocDisclaimer =
      'Draft prepared with BriefReady — please review all scope, payment, and legal terms before signing.';
    const p3DocSections = [
      {
        heading: 'Scope & Deliverables',
        body: 'Audit and optimize Core Web Vitals (LCP and INP) across the Shopify checkout extension and product detail pages.',
        bullets: [
          'Baseline Lighthouse & Web Vitals performance audit on staging',
          'Eliminate render-blocking scripts and optimize hero LCP assets',
          'Profile checkout extension bundle and deliver before/after report',
        ],
      },
      {
        heading: 'Timeline & Access',
        body: 'Target completion is Jan 12 based on staging store credentials and Figma specs provided at kickoff.',
      },
      {
        heading: 'Fee & Revisions',
        body: 'Fixed fee of $1,200 covers the agreed audit and optimization scope (14–16 estimated hours). Additional storefront features will be scoped separately.',
      },
    ];

    const seedMessages = [
      {
        id: newId(),
        projectId: p1Id,
        role: 'freelancer',
        messageKind: 'intake_note',
        content: p1Raw,
        metadataJson: null as Record<string, unknown> | null,
        createdAt: hoursAgo(6),
      },
      {
        id: newId(),
        projectId: p1Id,
        role: 'assistant',
        messageKind: 'ai_analysis',
        content:
          'I reviewed Aarav Mehta\'s brief. Confirmed client login, admin dashboard, and Stripe integration, and flagged 4 open gaps—most notably that ~$400 and "by this Friday" conflicts with a 28–40h full-stack scope. Review or refine the 4 draft questions on the right, or ask me to reword them before generating the client link.',
        metadataJson: null as Record<string, unknown> | null,
        createdAt: hoursAgo(6),
      },
      {
        id: newId(),
        projectId: p2Id,
        role: 'freelancer',
        messageKind: 'intake_note',
        content: p2Raw,
        metadataJson: null as Record<string, unknown> | null,
        createdAt: hoursAgo(3),
      },
      {
        id: newId(),
        projectId: p2Id,
        role: 'assistant',
        messageKind: 'ai_analysis',
        content:
          'Confirmed Next.js landing page and PostHog tracking requirements. Your 4 clarification questions have been approved and sent—waiting on Elena Vance to confirm the launch date, pricing copy ownership, and budget.',
        metadataJson: null as Record<string, unknown> | null,
        createdAt: hoursAgo(3),
      },
      {
        id: newId(),
        projectId: p3Id,
        role: 'freelancer',
        messageKind: 'intake_note',
        content: p3Raw,
        metadataJson: null as Record<string, unknown> | null,
        createdAt: hoursAgo(18),
      },
      {
        id: newId(),
        projectId: p3Id,
        role: 'assistant',
        messageKind: 'client_reply_summary',
        content:
          '**Marcus Chen** replied to your clarification questions — delivery is locked for **Jan 12** and staging store access + Figma specs are ready.\n\nI prepared a **Scope & Service Agreement PDF** below so you can review terms and share or download it before starting work.',
        metadataJson: {
          artifact: {
            type: 'document_pdf',
            docId: p3DocId,
            docType: 'agreement',
            title: p3DocTitle,
            subtitle: p3DocSubtitle,
            sections: p3DocSections,
            disclaimer: p3DocDisclaimer,
          },
        } as Record<string, unknown>,
        createdAt: minutesAgo(34),
      },
    ].map((msg) => {
      const encMsg = encryptProjectMessageFields(msg.id, msg.projectId, {
        content: msg.content,
        metadataJson: msg.metadataJson,
      });
      return {
        ...msg,
        content: encMsg.content,
        metadataJson: encMsg.metadataJson as Record<string, unknown> | null,
      };
    });

    await tx.insert(projectMessages).values(seedMessages);

    const p3Deliverables = [
      {
        id: 'p3-del-1',
        title: 'Shopify Checkout Extension CWV audit & JS payload trim',
        included: true,
      },
      {
        id: 'p3-del-2',
        title: 'Mobile checkout LCP optimization (4.2s down under 2.2s)',
        included: true,
      },
      {
        id: 'p3-del-3',
        title: 'Before/after Lighthouse & Web Vitals verification report',
        included: true,
      },
    ];
    const p3Milestones = [
      {
        id: 'p3-ms-1',
        title: 'Kickoff Deposit (50%)',
        dueTrigger: 'Due upon client sign-off of this scope contract',
        amountLabel: '$600',
      },
      {
        id: 'p3-ms-2',
        title: 'Final Launch & CWV Sign-Off (50%)',
        dueTrigger: 'By Jan 12 promo newsletter handoff',
        amountLabel: '$600',
      },
    ];
    const p3ContractLinkId = newId();
    const p3ContractToken = newClarificationToken();
    const p3ContractIntro =
      'Hi Marcus — all clarifications are locked in! Review the final deliverables, milestone schedule, and terms below, then sign to lock project scope.';

    const encDocFields = encryptProjectDocumentFields(p3DocId, p3Id, {
      title: p3DocTitle,
      subtitle: p3DocSubtitle,
      sectionsJson: p3DocSections,
      deliverablesJson: p3Deliverables,
      milestonesJson: p3Milestones,
      disclaimer: p3DocDisclaimer,
    });

    await tx.insert(projectDocuments).values({
      id: p3DocId,
      workspaceId,
      projectId: p3Id,
      docType: 'agreement',
      title: encDocFields.title,
      subtitle: encDocFields.subtitle,
      sectionsJson: encDocFields.sectionsJson as typeof p3DocSections,
      deliverablesJson: encDocFields.deliverablesJson as typeof p3Deliverables,
      milestonesJson: encDocFields.milestonesJson as typeof p3Milestones,
      disclaimer: encDocFields.disclaimer,
      clientApprovalToken: p3ContractToken,
      integritySig: signProjectDocument({
        workspaceId,
        projectId: p3Id,
        docType: 'agreement',
        title: p3DocTitle,
        subtitle: p3DocSubtitle,
        sectionsJson: p3DocSections,
        deliverablesJson: p3Deliverables,
        milestonesJson: p3Milestones,
        disclaimer: p3DocDisclaimer,
      }),
      createdAt: minutesAgo(34),
      updatedAt: minutesAgo(34),
    });

    await tx.insert(clarificationLinks).values({
      id: p3ContractLinkId,
      projectId: p3Id,
      linkType: 'contract_approval',
      documentId: p3DocId,
      token: p3ContractToken,
      roundNumber: 1,
      status: 'active',
      activatedAt: minutesAgo(34),
      ...encryptClarificationLinkFields(p3ContractLinkId, p3Id, {
        introMessage: p3ContractIntro,
      }),
      integritySig: signClarificationLink({
        id: p3ContractLinkId,
        projectId: p3Id,
        token: p3ContractToken,
        roundNumber: 1,
        introMessage: p3ContractIntro,
      }),
      expiresAt: daysFromNow(7),
      createdAt: minutesAgo(34),
    });

    await tx.insert(activityEvents).values([
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        eventType: 'task_completed',
        title: 'Completed baseline Lighthouse & Web Vitals trace',
        detail: 'Checkout Speed & CWV Optimization · 3h logged',
        createdAt: minutesAgo(14),
      },
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        eventType: 'client_replied',
        title: 'Marcus Chen replied to your questions',
        detail: 'Confirmed Jan 12 delivery date and staging access',
        createdAt: minutesAgo(35),
      },
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        eventType: 'scope_committed',
        title: 'Confirmed project scope for Kuro Gear',
        detail: '16h estimated · $1,200 fixed budget',
        createdAt: minutesAgo(34),
      },
      {
        id: newId(),
        workspaceId,
        projectId: p2Id,
        eventType: 'link_generated',
        title: 'Sent clarification questions to Elena Vance',
        detail: '4 questions awaiting reply for SaaS Landing + Waitlist Funnel',
        createdAt: hoursAgo(53),
      },
      {
        id: newId(),
        workspaceId,
        projectId: p1Id,
        eventType: 'gaps_flagged',
        title: 'Timeline and budget gaps flagged for Aarav Mehta',
        detail: 'Modern Business Site + Payments · Needs deadline and scope alignment',
        createdAt: hoursAgo(6),
      },
    ]);

    await tx.insert(workspaceNotes).values([
      {
        id: newId(),
        workspaceId,
        projectId: p3Id,
        title: 'Kuro Gear — CWV Audit & Asset Notes',
        category: 'spec',
        isPinned: true,
        content: `### Audit Targets (Before Jan 12)\n- Bring mobile **LCP** from 4.2s under **2.2s**\n- Audit checkout extension JS payload and trim unused polyfills\n- Deliver before/after Lighthouse PDF report prior to promo newsletter`,
        checklistJson: [
          { id: newId(), text: 'Confirm Shopify partner collaborator access works', done: true },
          { id: newId(), text: 'Export baseline WebPageTest & Lighthouse JSON', done: true },
          { id: newId(), text: 'Verify checkout extension INP under 150ms', done: false },
        ],
        createdAt: hoursAgo(2),
        updatedAt: minutesAgo(20),
      },
      {
        id: newId(),
        workspaceId,
        projectId: null,
        title: 'Weekly Capacity & Scope Protection Checklist',
        category: 'checklist',
        isPinned: true,
        content: `Keep weekly committed hours below **40h/week** so active client sprints never collide.\n\n> Never start unverified custom builds before client answers lock scope, deadline, and budget.`,
        checklistJson: [
          { id: newId(), text: 'Follow up with Elena Vance if launch date is missing by tomorrow', done: false },
          { id: newId(), text: 'Send revised phased quote PDF to Aarav Mehta before Friday', done: false },
        ],
        createdAt: hoursAgo(5),
        updatedAt: hoursAgo(1),
      },
    ]);
  });
}
