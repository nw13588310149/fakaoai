'use client';

import { useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

const KEY = 'fakao:theme';

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeMode = mode;
}

export function loadThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    /* ignore */
  }
  applyTheme(mode);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('fakao-theme', { detail: mode }));
}

export function useThemeMode(): [ThemeMode, (next: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>('system');
  useEffect(() => {
    const initial = loadThemeMode();
    setMode(initial);
    applyTheme(initial);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => {
      if (loadThemeMode() === 'system') applyTheme('system');
    };
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail;
      if (next) setMode(next);
    };
    mq.addEventListener('change', onMq);
    window.addEventListener('fakao-theme', onCustom);
    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('fakao-theme', onCustom);
    };
  }, []);
  return [mode, saveThemeMode];
}
