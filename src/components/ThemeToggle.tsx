'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';

const STORAGE_KEY = 'briefready-theme';

export function ThemeToggle() {
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    }
  }, []);

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    window.localStorage.setItem(STORAGE_KEY, nextDark ? 'dark' : 'light');
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle Daylight or Deep Space theme"
      title="Switch Daylight / Deep Space"
      className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
    >
      <Moon className="h-4 w-4 dark:hidden" aria-hidden="true" />
      <Sun className="hidden h-4 w-4 dark:block" aria-hidden="true" />
    </button>
  );
}
