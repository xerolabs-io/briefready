'use client';

import { useEffect, useState } from 'react';

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

export function getClerkThemeVariables(
  isDark: boolean,
  primaryStyle: 'contrast' | 'indigo' = 'indigo'
) {
  const colorPrimary =
    primaryStyle === 'contrast' ? (isDark ? '#ffffff' : '#18181b') : '#6366f1';
  const colorPrimaryForeground =
    primaryStyle === 'contrast' ? (isDark ? '#0b0b0f' : '#ffffff') : '#ffffff';

  return isDark
    ? {
        colorPrimary,
        colorPrimaryForeground,
        colorTextOnPrimaryBackground: colorPrimaryForeground,
        colorBackground: '#151722',
        colorForeground: '#f5f6fa',
        colorText: '#f5f6fa',
        colorMutedForeground: '#a1a1aa',
        colorTextSecondary: '#a1a1aa',
        colorMuted: '#1e2130',
        colorBorder: 'rgba(255, 255, 255, 0.12)',
        colorInput: '#1e2130',
        colorInputForeground: '#f5f6fa',
        colorInputBackground: '#1e2130',
        colorInputText: '#f5f6fa',
        colorNeutral: '#f5f6fa',
        colorShimmer: 'rgba(255, 255, 255, 0.08)',
        fontFamily: 'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        fontFamilyButtons:
          'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        borderRadius: '1.25rem',
      }
    : {
        colorPrimary,
        colorPrimaryForeground,
        colorTextOnPrimaryBackground: colorPrimaryForeground,
        colorBackground: '#ffffff',
        colorForeground: '#111827',
        colorText: '#111827',
        colorMutedForeground: '#6b7280',
        colorTextSecondary: '#6b7280',
        colorMuted: '#f4f4f6',
        colorBorder: 'rgba(17, 24, 39, 0.1)',
        colorInput: '#f4f4f6',
        colorInputForeground: '#111827',
        colorInputBackground: '#f4f4f6',
        colorInputText: '#111827',
        colorNeutral: '#111827',
        colorShimmer: 'rgba(17, 24, 39, 0.06)',
        fontFamily: 'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        fontFamilyButtons:
          'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        borderRadius: '1.25rem',
      };
}
