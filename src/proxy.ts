import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { hasClerkServerConfig } from '@/lib/clerk-config';
import { DEMO_COOKIE_NAME, verifyDemoCookieValue } from '@/lib/demo-cookie';

const PROTECTED_PAGE_PREFIXES = ['/dashboard', '/projects', '/tasks'];
const PROTECTED_API_PREFIXES = [
  '/api/workspace',
  '/api/projects',
  '/api/tasks',
  '/api/notes',
  '/api/billing',
  '/api/security',
  '/api/workers/retry',
];

function matchesAnyPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isProtectedPage(req: NextRequest): boolean {
  return matchesAnyPrefix(req.nextUrl.pathname, PROTECTED_PAGE_PREFIXES);
}

function isProtectedApi(req: NextRequest): boolean {
  return matchesAnyPrefix(req.nextUrl.pathname, PROTECTED_API_PREFIXES);
}

async function hasValidDemoCookie(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(DEMO_COOKIE_NAME)?.value;
  const verified = await verifyDemoCookieValue(token);
  return Boolean(verified);
}

const shouldEnableClerkProxy =
  Boolean(
    process.env.NEXT_PUBLIC_CLERK_PROXY_URL?.trim() ||
      process.env.CLERK_PROXY_URL?.trim(),
  ) ||
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '').startsWith('pk_live_');

const clerkProxy = clerkMiddleware(
  async (auth, req) => {
    if (req.nextUrl.pathname === '/') {
      const { userId } = await auth();
      if (userId || (await hasValidDemoCookie(req))) {
        return NextResponse.redirect(new URL('/dashboard', req.url));
      }
      return NextResponse.next();
    }

    if (!isProtectedPage(req) && !isProtectedApi(req)) {
      return NextResponse.next();
    }

    const { userId } = await auth();
    if (userId || (await hasValidDemoCookie(req))) {
      return NextResponse.next();
    }

    if (isProtectedApi(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const signInUrl = new URL('/sign-in', req.url);
    signInUrl.searchParams.set('redirect_url', req.nextUrl.pathname);
    return NextResponse.redirect(signInUrl);
  },
  shouldEnableClerkProxy
    ? { frontendApiProxy: { enabled: true } }
    : undefined,
);

export async function proxy(req: NextRequest, event: NextFetchEvent) {
  if (hasClerkServerConfig()) {
    return clerkProxy(req, event);
  }

  // Fallback while Clerk keys are not yet configured in .env:
  // still protect private pages/APIs unless a valid demo cookie is present.
  if (req.nextUrl.pathname === '/' && (await hasValidDemoCookie(req))) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }

  if (isProtectedPage(req) || isProtectedApi(req)) {
    if (await hasValidDemoCookie(req)) {
      return NextResponse.next();
    }

    if (isProtectedApi(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.redirect(new URL('/sign-in', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
    '/__clerk/:path*',
  ],
};
