import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFollowUpReminderMessage,
  formatOverdueElapsed,
  getLinkOverdueHours,
  isLinkOverdue,
  OVERDUE_LINK_THRESHOLD_HOURS,
} from '../src/lib/clarification/overdue-utils';

test('isLinkOverdue triggers cleanly at 48h only for active clarification links', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');
  const h47 = new Date(now - 47 * 3_600_000);
  const h48 = new Date(now - OVERDUE_LINK_THRESHOLD_HOURS * 3_600_000);
  const h55 = new Date(now - 55 * 3_600_000);

  assert.equal(isLinkOverdue({ status: 'active', createdAt: h47 }, now), false);
  assert.equal(isLinkOverdue({ status: 'active', createdAt: h48 }, now), true);
  assert.equal(getLinkOverdueHours({ status: 'active', createdAt: h55 }, now), 55);

  assert.equal(isLinkOverdue({ status: 'submitted', createdAt: h55 }, now), false);
  assert.equal(isLinkOverdue({ status: 'draft', createdAt: h55 }, now), false);

  // Draft created 60h ago but activated only 10h ago should NOT be overdue yet
  const activatedRecently = new Date(now - 10 * 3_600_000);
  assert.equal(
    isLinkOverdue(
      { status: 'active', createdAt: h55, activatedAt: activatedRecently },
      now,
    ),
    false,
  );
});

test('formatOverdueElapsed and buildFollowUpReminderMessage format client follow-up clearly', () => {
  assert.equal(formatOverdueElapsed(53), '53h');
  assert.equal(formatOverdueElapsed(76), '3d 4h');
  assert.equal(formatOverdueElapsed(72), '3d');

  const msg = buildFollowUpReminderMessage({
    clientName: 'Elena Vance',
    projectTitle: 'PulseOps Waitlist Funnel',
    token: 'abc123token',
    origin: 'https://briefready4u.vercel.app',
  });

  assert.match(msg, /Elena Vance/);
  assert.match(msg, /PulseOps Waitlist Funnel/);
  assert.match(msg, /https:\/\/briefready4u\.vercel\.app\/q\/abc123token/);
});
