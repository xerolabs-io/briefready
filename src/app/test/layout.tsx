import type { Metadata } from 'next';
import { Geist, Space_Grotesk, Space_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import './test-theme.css';

const spaceGrotesk = Space_Grotesk({
  variable: '--font-test-display',
  subsets: ['latin'],
  weight: ['500', '600'],
});

const geist = Geist({
  variable: '--font-test-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

const spaceMono = Space_Mono({
  variable: '--font-test-mono',
  subsets: ['latin'],
  weight: ['400'],
});

export const metadata: Metadata = {
  title: 'Homepage Preview',
  description:
    'Interactive dark and light theme preview of the redesigned BriefReady homepage.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function TestLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${spaceGrotesk.variable} ${geist.variable} ${spaceMono.variable} test-page-shell flex min-h-screen flex-col`}
    >
      {children}
    </div>
  );
}
