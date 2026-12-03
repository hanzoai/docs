// Brand tokens (monochrome --hanzo-*, --font-size-*, --z-*) load first so the
// theme + styles in global.css can override where they meet.
import '@hanzo/brand/styles/variables.css';
import './global.css';
import type { ReactNode } from 'react';
import { baseUrl, createMetadata } from '@/lib/metadata';
import { Provider } from './provider';
import { TreeProvider } from '@/lib/tree';
import { clientTree } from '@/lib/source';
import { RouterProvider } from '@/lib/router';
import { Analytics } from '@hanzo/docs-analytics';
import { WebMCP } from '@/components/webmcp';

export const metadata = createMetadata({
  title: {
    template: '%s | Hanzo Docs',
    default: 'Hanzo Docs — the AI operating system for business',
  },
  description:
    "The AI operating system for business. Building business software since 2014. Techstars '17. Every model, every tool, one key.",
  metadataBase: baseUrl,
});

export default function RootLayout({
  pathname,
  children,
}: {
  pathname?: string;
  children: ReactNode;
}) {
  return (
    <>
      <WebMCP />
      <Analytics product="docs" pathname={pathname}>
        <RouterProvider pathname={pathname}>
          <TreeProvider tree={clientTree()}>
            <Provider>{children}</Provider>
          </TreeProvider>
        </RouterProvider>
      </Analytics>
    </>
  );
}
