import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClientFeedItems,
  paginateItems,
} from './dashboardPagination';
import type {
  DashboardClientReply,
  DashboardProjectSummary,
} from './types';

function makeReply(id: string): DashboardClientReply {
  return {
    linkId: `link-${id}`,
    projectId: `proj-${id}`,
    projectTitle: `Project ${id}`,
    clientName: `Client ${id}`,
    clientNote: null,
    submittedAtIso: '2026-12-27T10:00:00.000Z',
    answers: [],
  };
}

function makePendingProject(id: string): DashboardProjectSummary {
  return {
    id: `proj-${id}`,
    title: `Pending ${id}`,
    clientName: `Waiting Client ${id}`,
    triageStatus: 'needs_reply',
    riskLevel: 'low',
    priorityScore: 50,
    deadlineText: 'Next week',
    budgetText: '$1,200',
    estimatedHoursMin: 6,
    estimatedHoursMax: 10,
    isCommitted: false,
    confirmedCount: 2,
    unresolvedCount: 1,
    activeLinkToken: `tok-${id}`,
    activeLinkQuestionCount: 3,
    updatedAtIso: '2026-12-27T10:00:00.000Z',
  };
}

test('paginateItems handles empty lists cleanly', () => {
  const result = paginateItems([], 2, 5);
  assert.deepEqual(result, {
    pageItems: [],
    currentPage: 1,
    totalPages: 1,
    totalItems: 0,
    startIndex: 0,
    endIndex: 0,
  });
});

test('paginateItems slices middle and final partial pages accurately', () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const page2 = paginateItems(items, 2, 5);
  assert.deepEqual(page2.pageItems, [6, 7, 8, 9, 10]);
  assert.equal(page2.currentPage, 2);
  assert.equal(page2.totalPages, 3);
  assert.equal(page2.startIndex, 6);
  assert.equal(page2.endIndex, 10);

  const page3 = paginateItems(items, 3, 5);
  assert.deepEqual(page3.pageItems, [11, 12]);
  assert.equal(page3.currentPage, 3);
  assert.equal(page3.startIndex, 11);
  assert.equal(page3.endIndex, 12);
});

test('paginateItems clamps out-of-range page numbers when data shrinks', () => {
  const items = ['a', 'b', 'c'];

  const clampedHigh = paginateItems(items, 5, 2);
  assert.equal(clampedHigh.currentPage, 2);
  assert.equal(clampedHigh.totalPages, 2);
  assert.deepEqual(clampedHigh.pageItems, ['c']);
  assert.equal(clampedHigh.startIndex, 3);
  assert.equal(clampedHigh.endIndex, 3);

  const clampedLow = paginateItems(items, 0, 2);
  assert.equal(clampedLow.currentPage, 1);
  assert.deepEqual(clampedLow.pageItems, ['a', 'b']);
});

test('buildClientFeedItems orders answered replies before pending links and filters properly', () => {
  const replies = [makeReply('1'), makeReply('2')];
  const pending = [makePendingProject('3'), makePendingProject('4')];

  const allFeed = buildClientFeedItems(replies, pending, 'all');
  assert.equal(allFeed.length, 4);
  assert.equal(allFeed[0].kind, 'answered');
  assert.equal(allFeed[1].kind, 'answered');
  assert.equal(allFeed[2].kind, 'waiting');
  assert.equal(allFeed[3].kind, 'waiting');

  const answeredOnly = buildClientFeedItems(replies, pending, 'answered');
  assert.equal(answeredOnly.length, 2);
  assert.ok(answeredOnly.every((item) => item.kind === 'answered'));

  const waitingOnly = buildClientFeedItems(replies, pending, 'waiting');
  assert.equal(waitingOnly.length, 2);
  assert.ok(waitingOnly.every((item) => item.kind === 'waiting'));
});
