import { DocsLayout } from '@hanzo/docs-base-ui/layouts/docs';
import type { ReactNode } from 'react';
import { source } from '@/lib/source';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={source.pageTree}
      nav={{
        title: '🪷 Zen LM',
        url: '/',
      }}
      sidebar={{
        banner: (
          <div className="p-3 rounded-lg bg-primary/10 text-sm">
            <a className="underline" href="/docs/models">Explore Zen 1 through Zen 8</a>
          </div>
        ),
      }}
      links={[
        { text: 'Hanzo Factory', url: 'https://factory.hanzo.ai/zenlm' },
        { text: 'Weights', url: 'https://huggingface.co/zenlm' },
      ]}
    >
      {children}
    </DocsLayout>
  );
}
