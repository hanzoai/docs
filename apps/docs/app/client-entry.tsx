import '@hanzo/brand/styles/variables.css';
import '@hanzo/ui/theme.css';
import 'katex/dist/katex.min.css';
import './global.css';

import { useEffect, useMemo } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import type * as PageTree from '@hanzo/docs-core/page-tree';
import { Analytics } from '@hanzo/docs-analytics';
import { Hanzo } from '@hanzo/ui';
import { WebMCP } from '@/components/webmcp';
import { RouterProvider } from '@/lib/router';
import { TreeProvider } from '@/lib/tree';
import { Provider } from '@/app/provider';
import { Shell } from '@/components/shell';
import { Page as Frame } from '@/components/page';
import { Body } from '@/components/mdx/prose';
import { Feedback } from '@/components/feedback';
import CallbackPage from '@/app/callback/page';
import { inlineCode } from '@/lib/inline-code';
import { reviveTree, type PageHydrationData } from '@/lib/tree-serial';
import { ThemeProvider, useTheme } from '@/lib/theme';
// Generated at build time into .build-ssr/client-tree.json and code-split into one shared chunk.
import rawTree from 'virtual:client-tree';

const tree = reviveTree(rawTree as PageTree.Root);

function StaticBody({ html }: { html: string }) {
  const inner = useMemo(() => ({ __html: html }), [html]);
  return <div id="docs-static-body" style={{ display: 'contents' }} dangerouslySetInnerHTML={inner} suppressHydrationWarning />;
}

function ClientApp({
  pageData,
  staticBodyHtml,
}: {
  pageData: PageHydrationData;
  staticBodyHtml: string;
}) {
  useEffect(() => {
    const cleanup = attachStaticInteractions();
    void mountIslands();
    return cleanup;
  }, []);

  if (pageData.kind === 'callback') {
    return (
      <>
        <WebMCP />
        <Analytics product="docs" pathname={pageData.pathname}>
          <RouterProvider pathname={pageData.pathname}>
            <TreeProvider tree={tree}>
              <Provider>
                <CallbackPage />
              </Provider>
            </TreeProvider>
          </RouterProvider>
        </Analytics>
      </>
    );
  }

  let content;
  if (pageData.kind === 'docs') {
    content = (
      <Shell>
        <Frame
          title={pageData.title}
          description={inlineCode(pageData.description)}
          crumbs={pageData.crumbs}
          toc={pageData.toc}
          previous={pageData.previous}
          next={pageData.next}
          updated={pageData.updated}
        >
          <Body>
            <StaticBody html={staticBodyHtml} />
          </Body>
          <Feedback />
        </Frame>
      </Shell>
    );
  } else if (pageData.kind === 'blog-post') {
    content = (
      <Shell>
        <Frame
          title={pageData.title}
          description={pageData.description}
          crumbs={pageData.crumbs}
          toc={pageData.toc}
        >
          <Body>
            <StaticBody html={staticBodyHtml} />
          </Body>
        </Frame>
      </Shell>
    );
  } else {
    content = (
      <Shell>
        <StaticBody html={staticBodyHtml} />
      </Shell>
    );
  }

  return (
    <>
      <WebMCP />
      <Analytics product="docs" pathname={pageData.pathname}>
        <RouterProvider pathname={pageData.pathname}>
          <TreeProvider tree={tree}>
            <Provider>{content}</Provider>
          </TreeProvider>
        </RouterProvider>
      </Analytics>
    </>
  );
}

const CHECK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

function activateTabGroup(groupEl: Element, val: string) {
  // Only target direct triggers/panels of this tab group (avoid clobbering nested tabs).
  const triggers = Array.from(groupEl.querySelectorAll('[data-docs-tab-trigger]')).filter(
    (el) => el.closest('[data-docs-tabs]') === groupEl,
  );
  const panels = Array.from(groupEl.querySelectorAll('[data-docs-tab-panel]')).filter(
    (el) => el.closest('[data-docs-tabs]') === groupEl,
  );
  if (!triggers.some((t) => t.getAttribute('data-docs-tab-trigger') === val)) return;

  for (const t of triggers) {
    const on = t.getAttribute('data-docs-tab-trigger') === val;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.setAttribute('data-state', on ? 'active' : 'inactive');
    (t as HTMLElement).style.borderBottomColor = on ? 'var(--color12)' : 'transparent';
    const label = t.firstElementChild as HTMLElement | null;
    if (label) label.style.color = on ? 'var(--color12)' : 'var(--color11)';
  }
  for (const p of panels) {
    const on = p.getAttribute('data-docs-tab-panel') === val;
    p.setAttribute('data-state', on ? 'active' : 'inactive');
    (p as HTMLElement).style.display = on ? 'flex' : 'none';
  }
}

function attachStaticInteractions(): () => void {
  const root = document.getElementById('docs-static-body');
  if (!root) return () => {};

  // Restore persisted tab selections on mount
  for (const groupEl of root.querySelectorAll('[data-docs-tabs][data-group-id]')) {
    const gid = groupEl.getAttribute('data-group-id');
    if (!gid) continue;
    const persist = groupEl.getAttribute('data-persist') === 'true';
    try {
      const stored = sessionStorage.getItem(gid) ?? (persist ? localStorage.getItem(gid) : null);
      if (stored) activateTabGroup(groupEl, stored);
    } catch {
      /* storage unavailable */
    }
  }

  const onClick = (e: MouseEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    // 1. Copy code button
    const copyBtn = target.closest('[data-docs-copy]');
    if (copyBtn) {
      const fig = copyBtn.closest('[data-docs-code-block]') ?? copyBtn.closest('figure');
      const text = fig?.querySelector('pre')?.textContent ?? '';
      if (text && navigator.clipboard) {
        void navigator.clipboard.writeText(text).then(() => {
          const prevHtml = copyBtn.innerHTML;
          const prevLabel = copyBtn.getAttribute('aria-label') ?? 'Copy code';
          copyBtn.setAttribute('aria-label', 'Copied');
          copyBtn.innerHTML = CHECK_SVG;
          setTimeout(() => {
            copyBtn.setAttribute('aria-label', prevLabel);
            copyBtn.innerHTML = prevHtml;
          }, 1500);
        });
      }
      return;
    }

    // 2. Tabs & CodeBlockTabs
    const tabTrigger = target.closest('[data-docs-tab-trigger]');
    if (tabTrigger) {
      const val = tabTrigger.getAttribute('data-docs-tab-trigger');
      const groupEl = tabTrigger.closest('[data-docs-tabs]');
      if (val && groupEl) {
        const gid = groupEl.getAttribute('data-group-id');
        if (gid) {
          const persist = groupEl.getAttribute('data-persist') === 'true';
          try {
            sessionStorage.setItem(gid, val);
            if (persist) localStorage.setItem(gid, val);
          } catch {
            /* storage unavailable */
          }
          for (const peer of document.querySelectorAll(`[data-docs-tabs][data-group-id="${CSS.escape(gid)}"]`)) {
            activateTabGroup(peer, val);
          }
        } else {
          activateTabGroup(groupEl, val);
        }
      }
      return;
    }

    // 3. Accordion toggle
    const accTrigger = target.closest('[data-docs-accordion-trigger]');
    if (accTrigger) {
      const acc = accTrigger.closest('[data-docs-accordion]');
      const body = acc?.querySelector(':scope > [data-docs-accordion-body]') as HTMLElement | null;
      const chev = accTrigger.querySelector('[data-docs-accordion-chevron]') as HTMLElement | null;
      if (body) {
        const nextOpen = accTrigger.getAttribute('aria-expanded') !== 'true';
        accTrigger.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        body.style.display = nextOpen ? 'flex' : 'none';
        if (chev) chev.style.transform = nextOpen ? 'rotate(90deg)' : 'rotate(0deg)';
      }
      return;
    }

    // 4. Folder toggle inside Files tree
    const folderTrigger = target.closest('[data-docs-folder-trigger]');
    if (folderTrigger) {
      const folder = folderTrigger.closest('[data-docs-folder]');
      const body = folder?.querySelector(':scope > [data-docs-folder-body]') as HTMLElement | null;
      if (body) {
        const nextOpen = folderTrigger.getAttribute('aria-expanded') !== 'true';
        folderTrigger.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        body.style.display = nextOpen ? 'flex' : 'none';
      }
      return;
    }

    // 5. DocsHero door switcher
    const doorBtn = target.closest('[data-door-btn]');
    if (doorBtn) {
      switchDoor(doorBtn);
    }
  };

  const onHoverOrFocus = (e: Event) => {
    const target = e.target instanceof Element ? e.target : null;
    const doorBtn = target?.closest('[data-door-btn]');
    if (doorBtn) switchDoor(doorBtn);
  };

  function switchDoor(btn: Element) {
    const id = btn.getAttribute('data-door-btn');
    const hero = btn.closest('[data-docs-hero]');
    if (!id || !hero) return;
    for (const b of hero.querySelectorAll('[data-door-btn]')) {
      const on = b.getAttribute('data-door-btn') === id;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      (b as HTMLElement).style.borderColor = on ? 'var(--color8)' : 'var(--borderColor)';
      (b as HTMLElement).style.backgroundColor = on ? 'var(--hover)' : 'var(--panel)';
    }
    for (const p of hero.querySelectorAll('[data-door-panel]')) {
      const on = p.getAttribute('data-door-panel') === id;
      (p as HTMLElement).style.display = on ? 'flex' : 'none';
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('mouseover', onHoverOrFocus);
  root.addEventListener('focusin', onHoverOrFocus);
  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('mouseover', onHoverOrFocus);
    root.removeEventListener('focusin', onHoverOrFocus);
  };
}

function IslandShell({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return <Hanzo theme={theme}>{children}</Hanzo>;
}

function IslandWrapper({ children }: { children: React.ReactNode }) {
  const initial =
    typeof document !== 'undefined' && document.documentElement.classList.contains('t_light')
      ? 'light'
      : 'dark';
  return (
    <ThemeProvider defaultTheme={initial}>
      <IslandShell>{children}</IslandShell>
    </ThemeProvider>
  );
}

async function mountIslands() {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-docs-island]'));
  if (nodes.length === 0) return;

  for (const el of nodes) {
    const name = el.getAttribute('data-docs-island');
    if (!name || el.dataset.islandMounted === '1') continue;
    el.dataset.islandMounted = '1';

    if (name === 'mermaid') {
      const chart = el.getAttribute('data-chart') ?? '';
      const { Mermaid } = await import('@/components/mdx/mermaid');
      createRoot(el).render(
        <IslandWrapper>
          <Mermaid chart={chart} />
        </IslandWrapper>,
      );
    } else if (name === 'ModelsCatalog') {
      const { ModelsCatalog } = await import('@/components/models-catalog');
      createRoot(el).render(
        <IslandWrapper>
          <ModelsCatalog />
        </IslandWrapper>,
      );
    } else if (name === 'ConnectorsCatalog') {
      const { ConnectorsCatalog } = await import('@/components/connectors-catalog');
      createRoot(el).render(
        <IslandWrapper>
          <ConnectorsCatalog />
        </IslandWrapper>,
      );
    } else if (name === 'InstallCatalog') {
      const { InstallCatalog } = await import('@/components/install-catalog');
      createRoot(el).render(
        <IslandWrapper>
          <InstallCatalog />
        </IslandWrapper>,
      );
    } else if (name === 'DeployButtonGenerator') {
      const { DeployButtonGenerator } = await import('@/components/deploy-button-generator');
      createRoot(el).render(
        <IslandWrapper>
          <DeployButtonGenerator />
        </IslandWrapper>,
      );
    } else if (name === 'HeroField') {
      const { HeroField } = await import('@/components/hero-field');
      createRoot(el).render(
        <IslandWrapper>
          <HeroField />
        </IslandWrapper>,
      );
    }
  }
}

// Hydrate the page root
const rootEl = document.getElementById('docs-root');
const dataEl = document.getElementById('__DOCS_PAGE_DATA__');
if (rootEl && dataEl?.textContent) {
  try {
    const pageData = JSON.parse(dataEl.textContent) as PageHydrationData;
    const staticEl = document.getElementById('docs-static-body');
    const staticBodyHtml = staticEl ? staticEl.innerHTML : '';
    hydrateRoot(rootEl, <ClientApp pageData={pageData} staticBodyHtml={staticBodyHtml} />);
  } catch (err) {
    console.error('[hanzo-docs] hydration error:', err);
  }
}
