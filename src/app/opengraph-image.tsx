import { ImageResponse } from 'next/og';

export const alt = 'BriefReady — Clarify Before You Commit';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#060609',
          color: '#f4f4f7',
          padding: '64px 72px',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
          }}
        >
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              backgroundColor: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="38" height="38" viewBox="0 0 24 24" fill="#0b0b0f">
              <circle cx="7.5" cy="7.5" r="3.5" />
              <circle cx="16.5" cy="7.5" r="3.5" />
              <circle cx="7.5" cy="16.5" r="3.5" />
              <circle cx="16.5" cy="16.5" r="3.5" />
              <rect x="8.5" y="10.5" width="7" height="3" rx="1.5" />
              <rect x="10.5" y="8.5" width="3" height="7" rx="1.5" />
            </svg>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: -0.5 }}>
              BriefReady
            </span>
            <span
              style={{
                fontSize: 14,
                letterSpacing: 3,
                color: '#818cf8',
                textTransform: 'uppercase',
              }}
            >
              Clarify First
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              fontSize: 60,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: -1.5,
              maxWidth: 960,
            }}
          >
            Clarify Before You Commit.
          </div>
          <div
            style={{
              fontSize: 26,
              color: '#989ba7',
              lineHeight: 1.4,
              maxWidth: 900,
            }}
          >
            Turn vague client messages into quote-verified briefs, one-time
            clarification links, and structured tasks.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14 }}>
          {[
            'No Silent AI Assumptions',
            'One-Time /q/ Client Links',
            'To-Do & Workspace Notes',
          ].map((pill) => (
            <div
              key={pill}
              style={{
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.14)',
                backgroundColor: '#0e0f15',
                padding: '12px 22px',
                fontSize: 18,
                color: '#e4e4e7',
              }}
            >
              {pill}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
