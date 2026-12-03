import type { ComponentProps, ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import type * as PageTree from '@hanzo/docs-core/page-tree';
import { getBreadcrumbItems } from '@hanzo/docs-core/breadcrumb';
import { findNeighbour, findSiblings } from '@hanzo/docs-core/page-tree';
import { PathUtils } from '@hanzo/docs-core/source';
import { flexsearch } from '@hanzo/docs-core/search/flexsearch';
import { exportEpub } from '@hanzo/docs-epub';
import { Analytics } from '@hanzo/docs-analytics';
import guiConfig from '@hanzo/ui/gui-config';
import { WebMCP } from '@/components/webmcp';
import { RouterProvider } from '@/lib/router';
import { TreeProvider } from '@/lib/tree';
import { Provider } from '@/app/provider';
import { Shell } from '@/components/shell';
import { Page as Frame } from '@/components/page';
import { A, Body } from '@/components/mdx/prose';
import { Card, Cards } from '@/components/mdx/blocks';
import { Mermaid } from '@/components/mdx/mermaid';
import { Feedback } from '@/components/feedback';
import { getMDXComponents } from '@/components/mdx';
import { MdxErrorBoundary } from '@/components/mdx-error-boundary';
import { inlineCode } from '@/lib/inline-code';
import { initSyncHighlighter } from '@/lib/highlight';
import { blog, clientTree, getPageMarkdownUrl, source } from '@/lib/source';
import { getSection } from '@/lib/source/navigation';
import { getLLMText } from '@/lib/get-llm-text';
import {
  reactNodeToText,
  reviveTree,
  serializeToc,
  serializeTree,
  type PageHydrationData,
} from '@/lib/tree-serial';
import { twinPath } from '@/lib/twin';
import LandingPage from '@/app/(landing)/page';
import BlogIndexPage from '@/app/(home)/blog/page';
import { Missing } from '@/components/missing';
import CallbackPage from '@/app/callback/page';
import { GET as getRss } from '@/app/(home)/blog/rss.xml/route';
import { GET as getLlmsTxt } from '@/app/llms.txt/route';
import { GET as getHomeMd } from '@/app/llms.mdx/content.md/route';
import { GET as getRefMd } from '@/app/llms.mdx/reference/content.md/route';
import { GET as getBlogMd } from '@/app/llms.mdx/blog/[[...slug]]/route';
import path from 'node:path';

export { initSyncHighlighter };

const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const PRODUCT_SECTIONS = new Set(['chat', 'llm', 'mcp', 'dev', 'zap']);

function sectionTags(slug: string | undefined): string | string[] {
  const section = getSection(slug);
  return PRODUCT_SECTIONS.has(section) ? [section, 'products'] : section;
}

let cachedSerializedTree: PageTree.Root | undefined;
let cachedRevivedTree: PageTree.Root | undefined;

export function getSerializedClientTree(): PageTree.Root {
  if (!cachedSerializedTree) {
    cachedSerializedTree = serializeTree(clientTree());
  }
  return cachedSerializedTree;
}

function getHydratedTree(): PageTree.Root {
  if (!cachedRevivedTree) {
    cachedRevivedTree = reviveTree(getSerializedClientTree());
  }
  return cachedRevivedTree;
}

export function getGuiBaseCss(): string {
  try {
    const cfg = guiConfig as { getCSS?: () => string };
    return typeof cfg.getCSS === 'function' ? cfg.getCSS() : '';
  } catch {
    return '';
  }
}

function renderWithRoot(pathname: string, children: ReactNode): string {
  return renderToString(
    <>
      <WebMCP />
      <Analytics product="docs" pathname={pathname}>
        <RouterProvider pathname={pathname}>
          <TreeProvider tree={getHydratedTree()}>
            <Provider>{children}</Provider>
          </TreeProvider>
        </RouterProvider>
      </Analytics>
    </>,
  );
}

function DocsCategory({ url }: { url: string }) {
  return (
    <Cards>
      {findSiblings(source.getPageTree(), url).map((item) => {
        if (item.type === 'separator') return null;
        if (item.type === 'folder') {
          if (!item.index) return null;
          item = item.index;
        }
        return (
          <Card key={item.url} title={item.name} href={item.url}>
            {item.description}
          </Card>
        );
      })}
    </Cards>
  );
}

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  markdownTwin?: string;
  noindex?: boolean;
  ogType?: 'website' | 'article';
}

export interface RenderedPageResult {
  html: string;
  pageData: PageHydrationData;
  meta: PageMeta;
}

export interface RenderedDocSummary {
  url: string;
  slugs: string[];
  title: string;
  description?: string;
  lastModified?: string;
  tag: string | string[];
  section: string;
  breadcrumbs: string[];
  structuredData: {
    headings: Array<{ id: string; content: string }>;
    contents: Array<{ heading?: string; content: string }>;
  };
  llmText: string;
  markdownSegments: string[];
}

export function getAllDocsSlugs(): string[][] {
  return source.getPages().map((p) => p.slugs);
}

export async function renderSingleDocPage(
  slug: string[],
): Promise<{ rendered: RenderedPageResult; summary: RenderedDocSummary } | null> {
  const page = source.getPage(slug);
  if (!page) return null;

  const loaded = await page.data.load();
  const { body: Mdx, toc, lastModified, structuredData } = loaded;
  const fullTree = source.getPageTree();
  const { previous, next } = findNeighbour(fullTree, page.url);
  const rawCrumbs = getBreadcrumbItems(page.url, fullTree);
  const crumbs = rawCrumbs.map((c) => ({
    name: reactNodeToText(c.name),
    ...(c.url ? { url: c.url } : {}),
  }));
  const tocSerialized = serializeToc(toc ?? []);
  const prevTurn = previous
    ? { name: reactNodeToText(previous.name), url: previous.url }
    : undefined;
  const nextTurn = next
    ? { name: reactNodeToText(next.name), url: next.url }
    : undefined;
  const updated = lastModified ? DAY.format(new Date(lastModified)) : undefined;

  const pageData: PageHydrationData = {
    kind: 'docs',
    pathname: page.url,
    title: page.data.title,
    description: page.data.description,
    crumbs,
    toc: tocSerialized,
    previous: prevTurn,
    next: nextTurn,
    updated,
  };

  const mdxComponents = getMDXComponents({
    a({ href, ...props }: ComponentProps<'a'>) {
      const found = source.getPageByHref(href ?? '', {
        dir: PathUtils.dirname(page.path),
      });
      if (!found) return <A href={href} {...props} />;
      const to = found.hash ? `${found.page.url}#${found.hash}` : found.page.url;
      const about = [found.page.data.title, found.page.data.description]
        .filter(Boolean)
        .join(' — ');
      return <A href={to} title={about} {...props} />;
    },
    Mermaid,
    DocsCategory: ({ url }: { url?: string }) => <DocsCategory url={url ?? page.url} />,
  });

  const html = renderWithRoot(
    page.url,
    <Shell>
      <Frame
        title={pageData.title}
        description={inlineCode(pageData.description)}
        crumbs={crumbs}
        toc={tocSerialized}
        previous={prevTurn}
        next={nextTurn}
        updated={updated}
      >
        <Body>
          <div id="docs-static-body" style={{ display: 'contents' }}>
            <MdxErrorBoundary>
              <Mdx components={mdxComponents} />
            </MdxErrorBoundary>
            {page.data.index ? <DocsCategory url={page.url} /> : null}
          </div>
        </Body>
        <Feedback />
      </Frame>
    </Shell>,
  );

  const llmText = await getLLMText(page);
  const breadcrumbStrings = getBreadcrumbItems(page.url, fullTree, {
    includePage: false,
    includeRoot: true,
  }).flatMap<string>((item, i) => {
    if (i === 0) return [];
    const txt = reactNodeToText(item.name);
    return txt ? [txt] : [];
  });

  const cleanDesc =
    page.data.description?.replaceAll('`', '') || 'Hanzo AI Cloud documentation';

  const summary: RenderedDocSummary = {
    url: page.url,
    slugs: page.slugs,
    title: page.data.title,
    description: page.data.description,
    lastModified: lastModified ? new Date(lastModified).toISOString() : undefined,
    tag: sectionTags(page.slugs[0]),
    section: getSection(page.slugs[0]),
    breadcrumbs: breadcrumbStrings,
    structuredData: structuredData ?? { headings: [], contents: [] },
    llmText,
    markdownSegments: getPageMarkdownUrl(page).segments,
  };

  return {
    rendered: {
      html,
      pageData,
      meta: {
        title: `${page.data.title} | Hanzo Docs`,
        description: cleanDesc,
        canonical: `https://docs.hanzo.ai${page.url}`,
        markdownTwin: twinPath(page.url),
        ogType: 'article',
      },
    },
    summary,
  };
}

export function renderLandingPage(): RenderedPageResult {
  const pageData: PageHydrationData = { kind: 'shell', pathname: '/' };
  const html = renderWithRoot(
    '/',
    <Shell>
      <div id="docs-static-body" style={{ display: 'contents' }}>
        <LandingPage />
      </div>
    </Shell>,
  );
  return {
    html,
    pageData,
    meta: {
      title: 'Hanzo Docs — the AI operating system for business',
      description:
        "The AI operating system for business. Building business software since 2014. Techstars '17. Every model, every tool, one key.",
      canonical: 'https://docs.hanzo.ai/',
      markdownTwin: '/index.md',
      ogType: 'website',
    },
  };
}

const NOT_FOUND_SUGGESTIONS = [
  { href: '/docs', title: 'Documentation' },
  { href: '/docs/quickstart', title: 'Quickstart' },
  { href: '/docs/openapi', title: 'API reference' },
  { href: '/docs/sdks', title: 'SDKs' },
  { href: '/docs/mcp', title: 'MCP' },
];

export function renderNotFoundPage(): RenderedPageResult {
  const pageData: PageHydrationData = { kind: 'shell', pathname: '/404' };
  const html = renderWithRoot(
    '/404',
    <Shell>
      <div id="docs-static-body" style={{ display: 'contents' }}>
        <Missing suggestions={NOT_FOUND_SUGGESTIONS} />
      </div>
    </Shell>,
  );
  return {
    html,
    pageData,
    meta: {
      title: 'Page not found | Hanzo Docs',
      description: 'Page not found',
      canonical: 'https://docs.hanzo.ai/404',
      noindex: true,
      ogType: 'website',
    },
  };
}

export function renderCallbackPage(): RenderedPageResult {
  const pageData: PageHydrationData = { kind: 'callback', pathname: '/callback' };
  const html = renderWithRoot('/callback', <CallbackPage />);
  return {
    html,
    pageData,
    meta: {
      title: 'Signing in | Hanzo Docs',
      description: 'Hanzo authentication callback',
      canonical: 'https://docs.hanzo.ai/callback',
      noindex: true,
      ogType: 'website',
    },
  };
}

export async function renderBlogRoutes(): Promise<{
  index: RenderedPageResult;
  posts: Array<{ slug: string; rendered: RenderedPageResult; markdown: string }>;
  indexMarkdown: string;
  rssXml: string;
}> {
  const indexPageData: PageHydrationData = { kind: 'shell', pathname: '/blog' };
  const indexHtml = renderWithRoot(
    '/blog',
    <Shell>
      <div id="docs-static-body" style={{ display: 'contents' }}>
        <BlogIndexPage />
      </div>
    </Shell>,
  );

  const index: RenderedPageResult = {
    html: indexHtml,
    pageData: indexPageData,
    meta: {
      title: 'Blog | Hanzo Docs',
      description: 'Announcements and updates from Hanzo.',
      canonical: 'https://docs.hanzo.ai/blog',
      markdownTwin: '/blog.md',
      ogType: 'website',
    },
  };

  const indexMdRes = await getBlogMd(new Request('https://docs.hanzo.ai/llms.mdx/blog/content.md'), {
    params: Promise.resolve({ slug: ['content.md'] }),
  });
  const indexMarkdown = await indexMdRes.text();

  const posts: Array<{ slug: string; rendered: RenderedPageResult; markdown: string }> = [];
  for (const page of blog.getPages()) {
    const slug = page.slugs[0];
    const data = page.data as unknown as {
      author?: string;
      date?: string | Date;
      title: string;
      description?: string;
      load: () => Promise<{
        body: React.ComponentType<{ components: object }>;
        toc: Array<{ title: ReactNode; url: string; depth: number }>;
      }>;
    };
    const { body: Mdx, toc } = await data.load();
    const when = DAY.format(
      new Date(data.date ?? path.basename(page.path, path.extname(page.path))),
    );
    const crumbs = [
      { name: 'Blog', url: '/blog' },
      { name: data.author ? `${data.author} · ${when}` : when },
    ];
    const tocSerialized = serializeToc(toc ?? []);
    const pageData: PageHydrationData = {
      kind: 'blog-post',
      pathname: page.url,
      title: data.title,
      description: data.description,
      crumbs,
      toc: tocSerialized,
    };
    const html = renderWithRoot(
      page.url,
      <Shell>
        <Frame title={data.title} description={data.description} crumbs={crumbs} toc={tocSerialized}>
          <Body>
            <div id="docs-static-body" style={{ display: 'contents' }}>
              <Mdx components={getMDXComponents()} />
            </div>
          </Body>
        </Frame>
      </Shell>,
    );
    const mdRes = await getBlogMd(
      new Request(`https://docs.hanzo.ai/llms.mdx/blog/${slug}/content.md`),
      { params: Promise.resolve({ slug: [slug, 'content.md'] }) },
    );
    posts.push({
      slug,
      rendered: {
        html,
        pageData,
        meta: {
          title: `${data.title} | Hanzo Docs`,
          description: data.description ?? 'Hanzo Docs Blog',
          canonical: `https://docs.hanzo.ai${page.url}`,
          markdownTwin: twinPath(page.url),
          ogType: 'article',
        },
      },
      markdown: await mdRes.text(),
    });
  }

  const rssXml = await getRss().text();
  return { index, posts, indexMarkdown, rssXml };
}

export async function renderStaticEndpoints(summaries: RenderedDocSummary[]): Promise<{
  llmsTxt: string;
  homeMd: string;
  refMd: string;
  searchJson: string;
  staticJson: string;
  sitemapXml: string;
  epubBuffer: Uint8Array | null;
}> {
  const llmsTxt = await getLlmsTxt().text();
  const homeMd = await getHomeMd().text();
  const refMd = await getRefMd().text();

  // Build Flexsearch static index from worker-collected summaries (headings-only, matching app/v1/search/route.ts)
  const searchApi = flexsearch({
    document: { tokenize: 'forward' },
    indexes: summaries.map((s) => ({
      id: s.url,
      url: s.url,
      title: s.title,
      description: s.description,
      tag: s.tag,
      breadcrumbs: s.breadcrumbs,
      structuredData: {
        headings: s.structuredData.headings,
        contents: [],
      },
    })),
  });
  const searchRes = await searchApi.staticGET();
  const searchJson = await searchRes.text();

  // Build /static.json (matching app/static.json/route.ts)
  const staticRecords = summaries.map((s) => ({
    id: s.url,
    structured: s.structuredData,
    tag: s.section,
    url: s.url,
    title: s.title,
    description: s.description,
    breadcrumbs: s.breadcrumbs,
  }));
  const staticJson = JSON.stringify(staticRecords);

  // Build /sitemap.xml
  const escXml = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const entries: Array<{ url: string; lastModified?: string; changeFrequency: string; priority: number }> = [
    { url: 'https://docs.hanzo.ai/', changeFrequency: 'monthly', priority: 1 },
    { url: 'https://docs.hanzo.ai/docs', changeFrequency: 'monthly', priority: 0.8 },
    ...summaries.map((s) => ({
      url: `https://docs.hanzo.ai${s.url}`,
      lastModified: s.lastModified,
      changeFrequency: 'weekly',
      priority: 0.5,
    })),
  ];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(
      (e) =>
        `  <url>\n    <loc>${escXml(e.url)}</loc>\n${
          e.lastModified ? `    <lastmod>${escXml(e.lastModified)}</lastmod>\n` : ''
        }    <changefreq>${e.changeFrequency}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`,
    )
    .join('\n')}\n</urlset>\n`;

  // Build /export/epub
  let epubBuffer: Uint8Array | null = null;
  try {
    const buf = await exportEpub({
      source,
      getMarkdown(page) {
        try {
          return page.data.getText('raw');
        } catch {
          return undefined;
        }
      },
      title: 'Hanzo Documentation',
      author: 'Hanzo AI',
      description: 'Complete documentation for Hanzo AI Cloud platform',
      cover: '/og.png',
    });
    epubBuffer = new Uint8Array(buf);
  } catch (e) {
    console.warn('[epub] skipped:', String(e));
  }

  return { llmsTxt, homeMd, refMd, searchJson, staticJson, sitemapXml, epubBuffer };
}
