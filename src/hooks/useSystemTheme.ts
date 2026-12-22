import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'talk3d:theme-pref-v1';

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage restriction errors
  }
  return 'system';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveEffectiveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  return getSystemPrefersDark() ? 'dark' : 'light';
}

export function applyThemeToDocument(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveEffectiveTheme(pref);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = resolved;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'dark' ? '#0B1020' : '#F7F8FC');
    }
  }
  return resolved;
}

export function saveThemePreference(pref: ThemePreference): ResolvedTheme {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Ignore quota errors
    }
  }
  return applyThemeToDocument(pref);
}

/**
 * Automatic Device Theme Hook.
 * Defaults to 'system' and listens to window.matchMedia('(prefers-color-scheme: dark)')
 * so the website switches between Dark and Light Mode live with zero page reload.
 */
export function useSystemTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() => getStoredThemePreference());
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveEffectiveTheme(getStoredThemePreference())
  );

  useEffect(() => {
    setResolvedTheme(applyThemeToDocument(preference));

    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    const onChange = () => {
      if (preference === 'system') {
        setResolvedTheme(applyThemeToDocument('system'));
      }
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // Legacy Safari/Android WebView fallback
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [preference]);

  const updatePreference = (next: ThemePreference) => {
    setPreference(next);
    setResolvedTheme(saveThemePreference(next));
  };

  return { preference, resolvedTheme, setPreference: updatePreference };
}
