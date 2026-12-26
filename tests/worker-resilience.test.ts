import assert from 'node:assert/strict';
import test from 'node:test';

test('computeRetrySchedule puts 1st failure at +15s cooldown, 2nd failure at back of pending queue, and exhausts to failed', async () => {
  const { computeRetrySchedule } = await import('../src/lib/worker-queue');

  const nowMs = 1_700_000_000_000;

  // Attempt 1 fails -> delayed 15s behind immediate pending work
  const firstFail = computeRetrySchedule(1, 3, nowMs, null);
  assert.equal(firstFail.status, 'pending');
  assert.equal(firstFail.nextRunAt.getTime(), nowMs + 15_000);

  // Attempt 2 fails when pending jobs sit up to +120s -> pushed strictly to the back (+130s)
  const secondFail = computeRetrySchedule(2, 3, nowMs, nowMs + 120_000);
  assert.equal(secondFail.status, 'pending');
  assert.equal(secondFail.nextRunAt.getTime(), nowMs + 130_000);

  // Attempt 2 fails when queue is otherwise empty -> at least +60s behind new arrivals
  const secondFailEmpty = computeRetrySchedule(2, 3, nowMs, null);
  assert.equal(secondFailEmpty.status, 'pending');
  assert.equal(secondFailEmpty.nextRunAt.getTime(), nowMs + 60_000);

  // Attempt 3 reaches maxAttempts -> permanently failed until explicit retry
  const thirdFail = computeRetrySchedule(3, 3, nowMs, nowMs + 120_000);
  assert.equal(thirdFail.status, 'failed');
});
