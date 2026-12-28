import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ClarificationPortalSkeleton } from '@/components/skeletons/PageSkeletons';
import { InviteAcceptClient } from '@/components/team/InviteAcceptClient';
import { isDatabaseConfigured } from '@/db';
import { isValidClarificationToken } from '@/lib/clarification/load-link';
import { loadPublicInvitePreview } from '@/lib/team/invite-preview';

export const metadata: Metadata = {
  title: 'Workspace Invite',
  description: 'Accept a shareable team invite link in BriefReady.',
  robots: { index: false, follow: false },
};

async function ResolvedInvitePage({
  paramsPromise,
}: {
  paramsPromise: Promise<{ token: string }>;
}) {
  await connection();

  if (!isDatabaseConfigured()) {
    return <InviteAcceptClient invite={null} />;
  }

  const { token } = await paramsPromise;
  const cleanToken = token.trim();
  if (!isValidClarificationToken(cleanToken)) {
    return <InviteAcceptClient invite={null} />;
  }

  const payload = await loadPublicInvitePreview(cleanToken);
  return <InviteAcceptClient invite={payload} />;
}

export default function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<ClarificationPortalSkeleton />}>
      <ResolvedInvitePage paramsPromise={params} />
    </Suspense>
  );
}
