'use client';

import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { FrameworkProvider } from '@hanzo/docs-core/framework';

const PathnameContext = createContext<string | null>(null);

export class NotFoundError extends Error {
  readonly code = 'NOT_FOUND';
  constructor() {
    super('Not Found');
  }
}

export function notFound(): never {
  throw new NotFoundError();
}

export function usePathname(): string {
  const ctx = use(PathnameContext);
  const [live, setLive] = useState<string>(
    () => ctx ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setLive(window.location.pathname);
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  return ctx ?? live;
}

const EMPTY_PARAMS: Record<string, string | string[]> = {};
function useParams(): Record<string, string | string[]> {
  return EMPTY_PARAMS;
}

export interface DocsRouter {
  push: (url: string) => void;
  replace: (url: string) => void;
  back: () => void;
  refresh: () => void;
  prefetch: (url?: string) => void;
}

const BROWSER_ROUTER: DocsRouter = {
  push(url: string) {
    if (typeof window !== 'undefined') window.location.assign(url);
  },
  replace(url: string) {
    if (typeof window !== 'undefined') window.location.replace(url);
  },
  back() {
    if (typeof window !== 'undefined') window.history.back();
  },
  refresh() {
    if (typeof window !== 'undefined') window.location.reload();
  },
  prefetch() {},
};

export function useRouter(): DocsRouter {
  return BROWSER_ROUTER;
}

export interface LinkProps extends Omit<ComponentProps<'a'>, 'href'> {
  href: string | { pathname?: string; hash?: string };
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
}

export function Link({
  href,
  prefetch: _prefetch,
  replace: _replace,
  scroll: _scroll,
  ...rest
}: LinkProps) {
  const resolved =
    typeof href === 'string'
      ? href
      : `${href.pathname ?? ''}${href.hash ? `#${href.hash}` : ''}`;
  return <a href={resolved} {...rest} />;
}

export default Link;

export function RouterProvider({
  pathname,
  children,
}: {
  pathname?: string;
  children: ReactNode;
}) {
  const value = useMemo(() => pathname ?? null, [pathname]);
  return (
    <PathnameContext value={value}>
      <FrameworkProvider
        Link={Link as never}
        usePathname={usePathname}
        useRouter={useRouter}
        useParams={useParams}
      >
        {children}
      </FrameworkProvider>
    </PathnameContext>
  );
}
