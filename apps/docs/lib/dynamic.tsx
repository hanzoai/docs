'use client';

import {
  lazy,
  Suspense,
  useEffect,
  useState,
  type ComponentType,
} from 'react';

export default function dynamic<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> } | ComponentType<P>>,
  options?: { ssr?: boolean },
): ComponentType<P> {
  const ssr = options?.ssr ?? true;
  const Lazy = lazy(async () => {
    const mod = await loader();
    return typeof mod === 'function' ? { default: mod } : mod;
  });

  return function DynamicComponent(props: P) {
    const [mounted, setMounted] = useState(ssr && typeof window !== 'undefined');
    useEffect(() => {
      setMounted(true);
    }, []);
    if (!mounted) return null;
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
