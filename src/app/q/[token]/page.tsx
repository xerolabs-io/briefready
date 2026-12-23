import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ClientClarificationPortal } from '@/components/q/ClientClarificationPortal';
import { isDatabaseConfigured } from '@/db';
import { loadPublicClarificationLink } from '@/lib/clarification/load-link';

export const metadata: Metadata = {
  title: 'Project Clarification Questions',
  description: 'Answer quick project clarification questions cleanly without logging in.',
  robots: { index: false, follow: false },
};

async function ResolvedClarificationPage({
  paramsPromise,
}: {
  paramsPromise: Promise<{ token: string }>;
}) {
  await connection();

  if (!isDatabaseConfigured()) {
    return <ClientClarificationPortal state="not_found" initialData={null} />;
  }

  const { token } = await paramsPromise;
  const loaded = await loadPublicClarificationLink(token);

  if (loaded.state === 'not_found') {
    return <ClientClarificationPortal state="not_found" initialData={null} />;
  }

  return (
    <ClientClarificationPortal state={loaded.state} initialData={loaded.data} />
  );
}

export default function PublicClarificationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen p-3 sm:p-5 lg:p-6">
          <div className="mx-auto max-w-3xl">
            <div className="bento-card flex min-h-72 items-center justify-center rounded-[28px] p-8">
              <p className="text-[14px] font-medium text-muted">
                Loading project questions&hellip;
              </p>
            </div>
          </div>
        </div>
      }
    >
      <ResolvedClarificationPage paramsPromise={params} />
    </Suspense>
  );
}
