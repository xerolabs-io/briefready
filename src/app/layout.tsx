import { ClerkThemeProvider } from '@/components/auth/ClerkThemeProvider';
import type { Metadata, Viewport } from 'next';
import {
  Geist,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
  Space_Grotesk,
  Space_Mono,
} from 'next/font/google';
import { hasClerkPublicConfig } from '@/lib/clerk-config';
import { getSiteUrl } from '@/lib/site-url';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

const spaceGrotesk = Space_Grotesk({
  variable: '--font-display',
  subsets: ['latin'],
  weight: ['500', '600'],
});

const geist = Geist({
  variable: '--font-geist',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

const spaceMono = Space_Mono({
  variable: '--font-space-mono',
  subsets: ['latin'],
  weight: ['400'],
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'BriefReady',
  title: {
    default: 'BriefReady — Clarify Before You Commit',
    template: '%s | BriefReady',
  },
  description:
    'Turn vague client messages into quote-verified project briefs, 5-question clarification links, and clarity-linked task lists without silent AI assumptions.',
  keywords: [
    'BriefReady',
    'freelance project brief',
    'client scope clarity',
    'scope creep prevention',
    'client clarification link',
    'freelancer task management',
    'project requirements analyzer',
  ],
  authors: [{ name: 'Team 8 Bits' }],
  creator: 'Team 8 Bits',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: '/',
    siteName: 'BriefReady',
    title: 'BriefReady — Clarify Before You Commit',
    description:
      'Analyze messy client requests with zero silent assumptions, share a one-time clarification link, and keep project capacity under control.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BriefReady — Clarify Before You Commit',
    description:
      'Quote-verified client brief extraction, one-time clarification links, and clarity-linked task tracking for freelancers.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f5' },
    { media: '(prefers-color-scheme: dark)', color: '#060609' },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  const clerkEnabled = hasClerkPublicConfig();
  const isProdClerkKey = (
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? ''
  ).startsWith('pk_live_');
  const clerkProxyUrl =
    process.env.NEXT_PUBLIC_CLERK_PROXY_URL?.trim() ||
    process.env.CLERK_PROXY_URL?.trim() ||
    (isProdClerkKey ? `${siteUrl}/__clerk` : undefined);

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${spaceGrotesk.variable} ${geist.variable} ${spaceMono.variable} h-full scroll-smooth antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('briefready-theme')==='dark'){document.documentElement.classList.add('dark');}}catch(e){}",
          }}
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        {clerkEnabled ? (
          <ClerkThemeProvider proxyUrl={clerkProxyUrl}>
            {children}
          </ClerkThemeProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
