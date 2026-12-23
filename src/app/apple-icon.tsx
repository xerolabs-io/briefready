import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#111116',
          borderRadius: 42,
        }}
      >
        <svg
          width="112"
          height="112"
          viewBox="0 0 24 24"
          fill="#ffffff"
        >
          <circle cx="7.5" cy="7.5" r="3.5" />
          <circle cx="16.5" cy="7.5" r="3.5" />
          <circle cx="7.5" cy="16.5" r="3.5" />
          <circle cx="16.5" cy="16.5" r="3.5" />
          <rect x="8.5" y="10.5" width="7" height="3" rx="1.5" />
          <rect x="10.5" y="8.5" width="3" height="7" rx="1.5" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
