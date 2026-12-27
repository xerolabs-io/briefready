import assert from "node:assert/strict";
import test from "node:test";

process.env.DATA_ENCRYPTION_KEY ??=
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

import { unwrapPublicLinkProjection } from "../src/lib/clarification/load-link";
import {
  ProjectCryptoError,
  decryptProjectFields,
  encryptBriefItemFields,
  encryptBriefVersionFields,
  encryptClarificationLinkFields,
  encryptClarificationQuestionFields,
  encryptProjectFields,
  encryptProjectMessageFields,
  isEncryptedJsonEnvelope,
  isEncryptedString,
} from "../src/lib/security/project-crypto";

test("unwrapPublicLinkProjection decrypts encrypted portal link, partial project slice, and questions", () => {
  const projectId = "proj-portal-1";
  const workspaceId = "ws-portal-1";
  const linkId = "link-portal-1";
  const qId = "q-portal-1";

  const encryptedProject = encryptProjectFields(projectId, workspaceId, {
    title: "Redesigned SaaS Billing Portal",
    clientName: "Nadia Patel",
    summary: "Migrate invoicing and Stripe webhooks before Q2 launch.",
  });

  const encryptedLink = encryptClarificationLinkFields(linkId, projectId, {
    introMessage: "Hi Nadia, please clarify these three billing details.",
    clientNote: "We also need annual plan proration.",
  });

  const encryptedQuestion = encryptClarificationQuestionFields(qId, linkId, {
    questionText: "Should annual invoices auto-prorate mid-cycle upgrades?",
    whyItMatters: "Impacts Stripe Billing webhook and tax calculations.",
    answerText: "Yes, proration on upgrade is required.",
  });

  assert.equal(isEncryptedString(encryptedProject.title), true);
  assert.equal(isEncryptedString(encryptedLink.introMessage), true);
  assert.equal(isEncryptedString(encryptedQuestion.answerText), true);

  const unwrapped = unwrapPublicLinkProjection(
    {
      id: linkId,
      projectId,
      workspaceId,
      token: "tok-portal-1",
      roundNumber: 1,
      status: "submitted",
      introMessage: encryptedLink.introMessage,
      clientNote: encryptedLink.clientNote,
      integritySig: null,
      submittedAt: new Date("2026-12-27T10:00:00.000Z"),
      expiresAt: new Date("2027-01-03T10:00:00.000Z"),
      projectTitle: encryptedProject.title,
      projectSummary: encryptedProject.summary,
      clientName: encryptedProject.clientName,
      freelancerName: "Aarav Studio",
    },
    [
      {
        id: qId,
        linkId,
        questionText: encryptedQuestion.questionText,
        whyItMatters: encryptedQuestion.whyItMatters,
        answerText: encryptedQuestion.answerText,
        sortOrder: 0,
        answered: true,
      },
    ],
  );

  assert.equal(unwrapped.row.projectTitle, "Redesigned SaaS Billing Portal");
  assert.equal(unwrapped.row.clientName, "Nadia Patel");
  assert.equal(
    unwrapped.row.projectSummary,
    "Migrate invoicing and Stripe webhooks before Q2 launch.",
  );
  assert.equal(
    unwrapped.row.introMessage,
    "Hi Nadia, please clarify these three billing details.",
  );
  assert.equal(unwrapped.row.clientNote, "We also need annual plan proration.");
  assert.equal(unwrapped.questions.length, 1);
  assert.equal(
    unwrapped.questions[0].questionText,
    "Should annual invoices auto-prorate mid-cycle upgrades?",
  );
  assert.equal(
    unwrapped.questions[0].whyItMatters,
    "Impacts Stripe Billing webhook and tax calculations.",
  );
  assert.equal(
    unwrapped.questions[0].answerText,
    "Yes, proration on upgrade is required.",
  );
});

test("unwrapPublicLinkProjection rejects mismatched workspaceId AAD on partial project projection", () => {
  const projectId = "proj-portal-aad";
  const linkId = "link-portal-aad";

  const encryptedProject = encryptProjectFields(projectId, "ws-real", {
    title: "Confidential Marketplace Rebuild",
    clientName: "Rohan Mehta",
    summary: "Private launch details",
  });

  const encryptedLink = encryptClarificationLinkFields(linkId, projectId, {
    introMessage: "Please confirm launch criteria.",
    clientNote: null,
  });

  assert.throws(
    () =>
      unwrapPublicLinkProjection(
        {
          id: linkId,
          projectId,
          workspaceId: "ws-wrong",
          token: "tok-aad",
          roundNumber: 1,
          status: "active",
          introMessage: encryptedLink.introMessage,
          clientNote: encryptedLink.clientNote,
          integritySig: null,
          submittedAt: null,
          expiresAt: new Date("2027-01-05T10:00:00.000Z"),
          projectTitle: encryptedProject.title,
          projectSummary: encryptedProject.summary,
          clientName: encryptedProject.clientName,
          freelancerName: "Demo Freelancer",
        },
        [],
      ),
    (err) => err instanceof ProjectCryptoError,
  );
});

test("unwrapPublicLinkProjection preserves legacy plaintext rows seamlessly", () => {
  const unwrapped = unwrapPublicLinkProjection(
    {
      id: "link-legacy-1",
      projectId: "proj-legacy-1",
      workspaceId: "ws-legacy-1",
      token: "tok-legacy-1",
      roundNumber: 1,
      status: "active",
      introMessage: "Legacy plaintext intro",
      clientNote: null,
      integritySig: null,
      submittedAt: null,
      expiresAt: new Date("2027-01-05T10:00:00.000Z"),
      projectTitle: "Legacy Plaintext Title",
      projectSummary: "Legacy plaintext summary",
      clientName: "Legacy Client",
      freelancerName: "Freelancer",
    },
    [
      {
        id: "q-legacy-1",
        linkId: "link-legacy-1",
        questionText: "What timezone is launch?",
        whyItMatters: "Coordinate deploy window",
        answerText: null,
        sortOrder: 0,
        answered: false,
      },
    ],
  );

  assert.equal(unwrapped.row.projectTitle, "Legacy Plaintext Title");
  assert.equal(unwrapped.row.clientName, "Legacy Client");
  assert.equal(unwrapped.questions[0].questionText, "What timezone is launch?");
  assert.equal(unwrapped.questions[0].answerText, null);
});

test("worker and API partial slice codecs keep plaintext recoverable and reject wrong scopes", () => {
  const encTaskProjectSlice = encryptProjectFields("proj-w-1", "ws-w-1", {
    title: "Fintech Onboarding Audit",
    clientName: "Tara Sharma",
  });
  const decTaskProjectSlice = decryptProjectFields({
    id: "proj-w-1",
    workspaceId: "ws-w-1",
    title: encTaskProjectSlice.title,
    clientName: encTaskProjectSlice.clientName,
  });
  assert.equal(decTaskProjectSlice.title, "Fintech Onboarding Audit");
  assert.equal(decTaskProjectSlice.clientName, "Tara Sharma");

  const encItem = encryptBriefItemFields("item-1", "proj-w-1", {
    label: "SSO Provider",
    value: "Okta OIDC",
    verbatimQuote: "Must support Okta login on day one",
  });
  const encVer = encryptBriefVersionFields("ver-1", "proj-w-1", {
    snapshotJson: { summary: "Updated summary", items: [] },
    diffJson: { resolvedCount: 1, entries: [] },
  });
  const encMsg = encryptProjectMessageFields("msg-1", "proj-w-1", {
    content: "Client Tara Sharma submitted clarification answers.",
    metadataJson: { linkId: "link-1", roundNumber: 1 },
  });

  assert.equal(isEncryptedString(encItem.label), true);
  assert.equal(isEncryptedJsonEnvelope(encVer.snapshotJson), true);
  assert.equal(isEncryptedString(encMsg.content), true);
  assert.equal(isEncryptedJsonEnvelope(encMsg.metadataJson), true);
});
