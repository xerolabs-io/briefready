import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BriefReady — Clarify Before You Commit',
    short_name: 'BriefReady',
    description:
      'Turn vague client messages into verified project briefs, one-time clarification links, and structured task plans.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f2f2f5',
    theme_color: '#111116',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
