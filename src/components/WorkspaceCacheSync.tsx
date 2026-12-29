'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { consumeWorkspaceMutated } from '@/lib/client-cache';

/**
 * Triggers a route refresh whenever a user navigates to a different workspace
 * route after any mutation, regardless of which link or back button was clicked.
 */
export function WorkspaceCacheSync() {
  const pathname = usePathname();
  const router = useRouter();
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (consumeWorkspaceMutated()) {
        router.refresh();
      }
    }
  }, [pathname, router]);

  return null;
}
