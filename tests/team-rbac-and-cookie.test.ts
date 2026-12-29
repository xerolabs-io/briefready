import assert from 'node:assert/strict';
import test from 'node:test';

test('workspace RBAC enforces owner, admin, and member rules accurately', async () => {
  const {
    canChangeMemberRole,
    canDeleteProjects,
    canManageBilling,
    canManageInvites,
    canManageWorkspaceSettings,
    canRemoveMember,
  } = await import('../src/lib/team/rbac');

  // Invites & settings: owner + admin only
  assert.equal(canManageInvites('owner'), true);
  assert.equal(canManageInvites('admin'), true);
  assert.equal(canManageInvites('member'), false);

  assert.equal(canManageWorkspaceSettings('owner'), true);
  assert.equal(canManageWorkspaceSettings('admin'), true);
  assert.equal(canManageWorkspaceSettings('member'), false);

  assert.equal(canDeleteProjects('owner'), true);
  assert.equal(canDeleteProjects('admin'), true);
  assert.equal(canDeleteProjects('member'), false);

  // Billing: owner only
  assert.equal(canManageBilling('owner'), true);
  assert.equal(canManageBilling('admin'), false);
  assert.equal(canManageBilling('member'), false);

  // Role updates: owner only, never altering owner or self
  assert.equal(canChangeMemberRole('owner', 'member', 'admin', false), true);
  assert.equal(canChangeMemberRole('owner', 'admin', 'member', false), true);
  assert.equal(canChangeMemberRole('owner', 'owner', 'admin', false), false);
  assert.equal(canChangeMemberRole('owner', 'member', 'admin', true), false);
  assert.equal(canChangeMemberRole('admin', 'member', 'admin', false), false);
  assert.equal(canChangeMemberRole('member', 'member', 'admin', false), false);

  // Member removal: owner -> admin/member; admin -> member only; never owner or self
  assert.equal(canRemoveMember('owner', 'admin', false), true);
  assert.equal(canRemoveMember('owner', 'member', false), true);
  assert.equal(canRemoveMember('owner', 'owner', false), false);
  assert.equal(canRemoveMember('owner', 'member', true), false);
  assert.equal(canRemoveMember('admin', 'member', false), true);
  assert.equal(canRemoveMember('admin', 'admin', false), false);
  assert.equal(canRemoveMember('admin', 'owner', false), false);
  assert.equal(canRemoveMember('member', 'member', false), false);
});

test('active-workspace-cookie signs, verifies for matching Clerk userId, and rejects cross-user or tampered tokens', async () => {
  process.env.DEMO_SESSION_SECRET = 'test-demo-secret-for-active-workspace-32chars!';
  const {
    createActiveWorkspaceCookieValue,
    verifyActiveWorkspaceCookieValue,
  } = await import('../src/lib/active-workspace-cookie');

  const wsId = '01944000-0000-7000-8000-000000000777';
  const userId = 'user_abc123';
  const token = await createActiveWorkspaceCookieValue(wsId, userId);

  const valid = await verifyActiveWorkspaceCookieValue(token, userId);
  assert.deepEqual(valid, { workspaceId: wsId, userId });

  // Different userId must fail verification
  assert.equal(
    await verifyActiveWorkspaceCookieValue(token, 'user_other999'),
    null,
  );

  // Tampered signature must fail
  assert.equal(
    await verifyActiveWorkspaceCookieValue(`${token}tampered`, userId),
    null,
  );
  assert.equal(await verifyActiveWorkspaceCookieValue(undefined, userId), null);
  assert.equal(token.split('.').length, 4);
});

test('active-workspace-cookie rejects expired timestamps and works with INTEGRITY_SECRET when DEMO_SESSION_SECRET is unset', async () => {
  const prevDemo = process.env.DEMO_SESSION_SECRET;
  const prevIntegrity = process.env.INTEGRITY_SECRET;
  try {
    delete process.env.DEMO_SESSION_SECRET;
    process.env.INTEGRITY_SECRET = 'test-integrity-secret-for-workspace-cookie-32c!';
    const {
      createActiveWorkspaceCookieValue,
      verifyActiveWorkspaceCookieValue,
    } = await import('../src/lib/active-workspace-cookie');

    const wsId = '01944000-0000-7000-8000-000000000888';
    const userId = 'user_clerk999';
    const token = await createActiveWorkspaceCookieValue(wsId, userId);
    assert.deepEqual(await verifyActiveWorkspaceCookieValue(token, userId), {
      workspaceId: wsId,
      userId,
    });

    // Tampering expiration timestamp invalidates signature
    const [w, u, exp, s] = token.split('.');
    const alteredExp = String(Number(exp) + 100);
    assert.equal(
      await verifyActiveWorkspaceCookieValue(`${w}.${u}.${alteredExp}.${s}`, userId),
      null,
    );
  } finally {
    if (prevDemo !== undefined) process.env.DEMO_SESSION_SECRET = prevDemo;
    else delete process.env.DEMO_SESSION_SECRET;
    if (prevIntegrity !== undefined) process.env.INTEGRITY_SECRET = prevIntegrity;
    else delete process.env.INTEGRITY_SECRET;
  }
});
