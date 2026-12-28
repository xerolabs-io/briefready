'use client';

import { dark } from '@clerk/ui/themes';
import { useSyncExternalStore } from 'react';

function subscribeToThemeClass(onStoreChange: () => void) {
  if (typeof document === 'undefined') {
    return () => {};
  }
  const root = document.documentElement;
  const observer = new MutationObserver(onStoreChange);
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('storage', onStoreChange);
  return () => {
    observer.disconnect();
    window.removeEventListener('storage', onStoreChange);
  };
}

function getIsDarkSnapshot(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

function getIsDarkServerSnapshot(): boolean {
  return false;
}

export function useIsDarkTheme(): boolean {
  return useSyncExternalStore(
    subscribeToThemeClass,
    getIsDarkSnapshot,
    getIsDarkServerSnapshot,
  );
}

export function getClerkThemeVariables(
  isDark: boolean,
  primaryStyle: 'contrast' | 'indigo' = 'indigo',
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
        colorBackground: '#0e0f15',
        colorForeground: '#f4f4f7',
        colorText: '#f4f4f7',
        colorMutedForeground: '#989ba7',
        colorTextSecondary: '#989ba7',
        colorMuted: '#141620',
        colorBorder: 'rgba(255, 255, 255, 0.12)',
        colorInput: '#141620',
        colorInputForeground: '#f4f4f7',
        colorInputBackground: '#141620',
        colorInputText: '#f4f4f7',
        colorNeutral: '#f4f4f7',
        colorShimmer: 'rgba(255, 255, 255, 0.08)',
        fontFamily: 'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        fontFamilyButtons:
          'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        borderRadius: '1rem',
      }
    : {
        colorPrimary,
        colorPrimaryForeground,
        colorTextOnPrimaryBackground: colorPrimaryForeground,
        colorBackground: '#ffffff',
        colorForeground: '#0b0b0f',
        colorText: '#0b0b0f',
        colorMutedForeground: '#5c5f68',
        colorTextSecondary: '#5c5f68',
        colorMuted: '#f7f7fa',
        colorBorder: 'rgba(15, 15, 20, 0.1)',
        colorInput: '#f7f7fa',
        colorInputForeground: '#0b0b0f',
        colorInputBackground: '#f7f7fa',
        colorInputText: '#0b0b0f',
        colorNeutral: '#0b0b0f',
        colorShimmer: 'rgba(15, 15, 20, 0.06)',
        fontFamily: 'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        fontFamilyButtons:
          'var(--font-jakarta), ui-sans-serif, system-ui, sans-serif',
        borderRadius: '1rem',
      };
}

export function getClerkAuthAppearance(isDark: boolean) {
  return {
    theme: isDark ? dark : undefined,
    variables: getClerkThemeVariables(isDark, 'indigo'),
    elements: {
      rootBox: 'w-full',
      cardBox:
        'w-full rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--nav-shadow)]',
      card: 'w-full bg-[var(--bg-card)] text-[var(--text-main)] shadow-none rounded-[28px]',
      headerTitle:
        'text-[var(--text-main)] font-semibold tracking-tight text-xl',
      headerSubtitle: 'text-[var(--text-muted)] text-[13.5px]',
      socialButtonsBlockButton:
        'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-main)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors rounded-xl',
      socialButtonsBlockButtonText: 'text-[var(--text-main)] font-medium',
      dividerLine: 'bg-[var(--border-subtle)]',
      dividerText: 'text-[var(--text-muted)] text-xs',
      formFieldLabel: 'text-[var(--text-main)] text-[13px] font-medium',
      formFieldInput:
        'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-main)] placeholder:text-[var(--text-muted)] rounded-xl focus:border-indigo-500 focus:ring-0',
      formFieldInputShowPasswordButton: 'text-[var(--text-muted)]',
      formButtonPrimary:
        'bg-[#6366f1] hover:bg-[#4f46e5] text-white font-semibold rounded-xl shadow-none transition-colors',
      footer:
        'border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 rounded-b-[28px]',
      footerActionText: 'text-[var(--text-muted)]',
      footerActionLink:
        'text-indigo-500 hover:text-indigo-400 font-semibold',
      identityPreviewText: 'text-[var(--text-main)]',
      identityPreviewEditButton: 'text-indigo-500',
      formResendCodeLink: 'text-indigo-500',
      otpCodeFieldInput:
        'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-main)] rounded-xl',
      alert: 'rounded-xl border border-[var(--border-subtle)]',
    },
  };
}
