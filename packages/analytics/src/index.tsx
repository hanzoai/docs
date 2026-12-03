'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { startTags } from '@hanzo/event';
import { AnalyticsProvider, usePageview } from '@hanzo/event/react';
import { GuiProvider } from '@hanzo/gui';
import guiConfig from '@hanzo/ui/gui-config';
import { Consent } from '@hanzo/ui/consent';

export { useAnalytics } from '@hanzo/event/react';
export { EVENTS } from '@hanzo/event';

/** The ONE Hanzo Cloud telemetry front door — POST api.hanzo.ai/v1/event. */
const HOST = 'https://api.hanzo.ai';

/** The sites one visit can cross; GA4 keeps it one session across them. */
const DOMAINS = [
  'hanzo.ai',
  'docs.hanzo.ai',
  'hanzo.id',
  'hanzo.build',
  'platform.hanzo.ai',
  'hanzo.app',
  'hanzo.chat',
  'pay.hanzo.ai',
];

if (typeof globalThis !== 'undefined') {
  const g = globalThis as { __HANZO_TELEMETRY__?: { enabled?: boolean } };
  g.__HANZO_TELEMETRY__ = { ...g.__HANZO_TELEMETRY__, enabled: false };
}

function useLocationPathname(initial?: string): string {
  const [pathname, setPathname] = useState<string>(
    () => initial ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setPathname(window.location.pathname);
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  return pathname;
}

function Pageview({ pathname }: { pathname?: string }) {
  usePageview(useLocationPathname(pathname));
  return null;
}

function Tags() {
  useEffect(() => startTags({ domains: [window.location.hostname, ...DOMAINS] }), []);
  return null;
}

export function Analytics({
  product = 'docs',
  pathname,
  children,
}: {
  product?: string;
  pathname?: string;
  children?: ReactNode;
}) {
  return (
    <AnalyticsProvider config={{ product, host: HOST }}>
      <Tags />
      <Pageview pathname={pathname} />
      {children}
      <GuiProvider config={guiConfig as never} defaultTheme="dark">
        <Consent />
      </GuiProvider>
    </AnalyticsProvider>
  );
}
export default Analytics;
