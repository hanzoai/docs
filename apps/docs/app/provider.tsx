'use client';

import { useState, type ReactNode } from 'react';
import { Hanzo } from '@hanzo/ui';
import { SearchProvider } from '@/components/search';
import { ThemeProvider, type ThemeName } from '@/lib/theme';

// ONE authority for the theme: the `t_dark` / `t_light` class on <html>.
export function Provider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>('dark');

  return (
    <ThemeProvider defaultTheme="dark" onChangeTheme={setTheme}>
      <Hanzo theme={theme}>
        <SearchProvider>{children}</SearchProvider>
      </Hanzo>
    </ThemeProvider>
  );
}
