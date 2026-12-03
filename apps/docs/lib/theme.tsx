'use client';

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ThemeName = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'theme';

/** Inline pre-paint script to apply stored theme before first paint (zero FOUC). */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('theme');var r=document.documentElement;if(t==='light'){r.classList.remove('t_dark');r.classList.add('t_light');}else{r.classList.remove('t_light');r.classList.add('t_dark');}}catch(e){}})();`;

interface ThemeContextValue {
  theme: ThemeName;
  resolvedTheme: ThemeName;
  setTheme: (next: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  resolvedTheme: 'dark',
  setTheme: () => {},
});

function applyDomTheme(next: ThemeName) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (next === 'light') {
    root.classList.remove('t_dark');
    root.classList.add('t_light');
  } else {
    root.classList.remove('t_light');
    root.classList.add('t_dark');
  }
}

export function ThemeProvider({
  defaultTheme = 'dark',
  onChangeTheme,
  children,
}: {
  defaultTheme?: ThemeName;
  onChangeTheme?: (next: ThemeName) => void;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemeName>(defaultTheme);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      const initial: ThemeName =
        stored === 'light' || document.documentElement.classList.contains('t_light')
          ? 'light'
          : 'dark';
      setThemeState(initial);
      applyDomTheme(initial);
      onChangeTheme?.(initial);
    } catch {
      /* storage unavailable */
    }
    const onExternal = (e: Event) => {
      const next: ThemeName = (e as CustomEvent<string>).detail === 'light' ? 'light' : 'dark';
      setThemeState(next);
      onChangeTheme?.(next);
    };
    window.addEventListener('hanzo:theme-change', onExternal);
    return () => window.removeEventListener('hanzo:theme-change', onExternal);
  }, [onChangeTheme]);

  const setTheme = useCallback(
    (raw: string) => {
      const next: ThemeName = raw === 'light' ? 'light' : 'dark';
      setThemeState(next);
      applyDomTheme(next);
      onChangeTheme?.(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* storage unavailable */
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('hanzo:theme-change', { detail: next }));
      }
    },
    [onChangeTheme],
  );

  const value = useMemo(
    () => ({ theme, resolvedTheme: theme, setTheme }),
    [theme, setTheme],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme() {
  return use(ThemeContext);
}

export function useThemeSetting() {
  const { theme, resolvedTheme, setTheme } = use(ThemeContext);
  return {
    current: theme,
    resolvedTheme,
    set: setTheme,
  };
}
