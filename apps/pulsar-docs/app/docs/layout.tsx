import { DocsLayout } from '@hanzo/docs-base-ui/layouts/docs';
import type { ReactNode } from 'react';
import { source } from '@/lib/source';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={source.pageTree}
      nav={{
        title: 'Pulsar',
        url: '/',
      }}
      links={[
        { text: 'GitHub', url: 'https://git.hanzo.ai/luxfi/pulsar' },
        { text: 'Spec PDF', url: 'https://git.hanzo.ai/luxfi/pulsar/src/branch/main/spec/pulsar.pdf' },
      ]}
    >
      {children}
    </DocsLayout>
  );
}
