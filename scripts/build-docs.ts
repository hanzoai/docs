#!/usr/bin/env bun
/**
 * Shared pure-Bun static docs builder for all Hanzo secondary documentation sites.
 * Uses Bun.build() + Bun.markdown.html() — zero Next.js, zero Fumadocs, zero Vite/esbuild.
 *
 * Usage:
 *   bun scripts/build-docs.ts apps/zen-docs
 *   bun scripts/build-docs.ts .
 *   bun scripts/build-docs.ts --all
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

export interface SiteConfig {
  name: string;
  title: string;
  description: string;
  url: string;
  repoUrl?: string;
  badge?: string;
  cta?: { label: string; href: string; secondaryLabel?: string; secondaryHref?: string };
  nav?: Array<{ label: string; href: string }>;
  stats?: Array<{ value: string; label: string }>;
  features?: Array<{ title: string; description: string; href?: string }>;
}

export interface HeadingItem {
  id: string;
  text: string;
  depth: number;
}

export interface DocPage {
  slug: string[];
  url: string;
  relPath: string;
  title: string;
  description: string;
  bodyMd: string;
  html: string;
  headings: HeadingItem[];
  date?: string;
  author?: string;
  section: 'docs' | 'blog';
}

export type NavNode =
  | { kind: 'separator'; title: string }
  | { kind: 'link'; title: string; url: string; external?: boolean }
  | { kind: 'folder'; title: string; url?: string; children: NavNode[] };

export interface BundledAssets {
  jsFileName: string;
  jsContent: Uint8Array;
  cssFileName: string;
  cssContent: Uint8Array;
}

const SCRIPT_DIR = import.meta.dirname;
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

function escHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function unquoteYaml(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return String(JSON.parse(s));
      } catch {
        return s.slice(1, -1);
      }
    }
    return s.slice(1, -1);
  }
  return s;
}

export function parseFrontmatter(src: string): {
  data: Record<string, string>;
  body: string;
} {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(src);
  if (!m) return { data: {}, body: src };
  const data: Record<string, string> = {};
  for (const rawLine of m[1]!.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const key = line.slice(0, colon).trim();
    const val = line.slice(colon + 1).trim();
    if (val) data[key] = unquoteYaml(val);
  }
  return { data, body: m[2]! };
}

function titleFromSlug(slug: string[]): string {
  const last = slug[slug.length - 1] ?? 'index';
  if (last === 'index') return 'Overview';
  return last
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Convert common MDX directives/components to clean semantic HTML while leaving
 * fenced code blocks untouched, then render Markdown with Bun.markdown.html().
 */
export function renderMdxToHtml(md: string): { html: string; headings: HeadingItem[] } {
  const fences: string[] = [];
  let text = md.replace(/(^|\n)(```[\s\S]*?\n```|~~~[\s\S]*?\n~~~)/g, (_m, lead, block) => {
    const idx = fences.push(block) - 1;
    return `${lead}@@FENCE_${idx}@@`;
  });

  // Strip MDX comments and top-level import/export statements
  text = text.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  text = text.replace(/^(?:import|export)\s+[^\n]*$/gm, '');

  // Convert <Callout title="...">...</Callout>, <Note>, <Tip>, <Warning>, <Info>
  text = text.replace(
    /<(Callout|Note|Tip|Warning|Info)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (_m, tag, attrs, inner) => {
      const titleMatch = /title=["']([^"']+)["']/.exec(attrs);
      const title = titleMatch ? titleMatch[1] : tag === 'Callout' ? '' : tag;
      const bodyHtml = Bun.markdown.html(inner.trim(), {
        tables: true,
        strikethrough: true,
        tasklists: true,
        autolinks: true,
      });
      return `\n<div class="hd-callout">${title ? `<div class="hd-callout-title">${escHtml(title)}</div>` : ''}${bodyHtml}</div>\n`;
    },
  );

  // Convert <Cards> / <Card title="..." href="..." description="..." />
  text = text.replace(/<Cards\b[^>]*>([\s\S]*?)<\/Cards>/gi, (_m, inner) => {
    const cards: string[] = [];
    const cardRe = /<Card\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Card>)/gi;
    for (const cm of inner.matchAll(cardRe)) {
      const attrs = cm[1] ?? '';
      const body = (cm[2] ?? '').trim();
      const title = /title=["']([^"']+)["']/.exec(attrs)?.[1] ?? '';
      const href = /href=["']([^"']+)["']/.exec(attrs)?.[1] ?? '#';
      const desc = /description=["']([^"']+)["']/.exec(attrs)?.[1] ?? body;
      cards.push(
        `<a class="hd-card" href="${escHtml(href)}"><div class="hd-card-title">${escHtml(title)}</div>${desc ? `<div class="hd-card-desc">${escHtml(desc)}</div>` : ''}</a>`,
      );
    }
    return `\n<div class="hd-cards">${cards.join('')}</div>\n`;
  });

  // Convert <Tabs items={[...]}> <Tab value="...">...</Tab> </Tabs>
  text = text.replace(/<Tabs\b[^>]*>([\s\S]*?)<\/Tabs>/gi, (_m, inner) => {
    const tabs: Array<{ label: string; html: string }> = [];
    const tabRe = /<Tab\b([^>]*)>([\s\S]*?)<\/Tab>/gi;
    for (const tm of inner.matchAll(tabRe)) {
      const attrs = tm[1] ?? '';
      const label =
        /(?:value|title|label)=["']([^"']+)["']/.exec(attrs)?.[1] ?? `Tab ${tabs.length + 1}`;
      const restored = (tm[2] ?? '').replace(/@@FENCE_(\d+)@@/g, (_fm, i) => fences[Number(i)] ?? '');
      const html = Bun.markdown.html(restored.trim(), {
        tables: true,
        strikethrough: true,
        tasklists: true,
        autolinks: true,
      });
      tabs.push({ label, html });
    }
    if (tabs.length === 0) return inner;
    const bar = tabs
      .map(
        (t, i) =>
          `<button type="button" class="hd-tab-btn${i === 0 ? ' active' : ''}">${escHtml(t.label)}</button>`,
      )
      .join('');
    const panels = tabs
      .map((t, i) => `<div class="hd-tab-panel${i === 0 ? ' active' : ''}">${t.html}</div>`)
      .join('');
    return `\n<div class="hd-tabs"><div class="hd-tab-bar">${bar}</div>${panels}</div>\n`;
  });

  // Unwrap wrapper JSX tags like <Steps>, <Step>, <Accordions>, <Accordion>, <Files>
  text = text.replace(/<\/?(?:Steps|Step|Accordions|Accordion|Files|Folder|File|TypeTable)\b[^>]*>/gi, '');

  // Restore fenced code blocks before Bun.markdown.html()
  text = text.replace(/@@FENCE_(\d+)@@/g, (_m, i) => fences[Number(i)] ?? '');

  const html = Bun.markdown.html(text, {
    headings: { ids: true },
    tables: true,
    strikethrough: true,
    tasklists: true,
    autolinks: true,
  });

  const headings: HeadingItem[] = [];
  for (const hm of html.matchAll(/<h([23])\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)) {
    const depth = Number(hm[1]);
    const id = hm[2]!;
    const clean = hm[3]!.replace(/<[^>]+>/g, '').trim();
    if (clean) headings.push({ id, text: clean, depth });
  }

  return { html, headings };
}

function walkMarkdownFiles(dir: string, base = dir, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(full, base, out);
    } else if (entry.isFile() && /\.(?:mdx|md)$/.test(entry.name)) {
      out.push(path.relative(base, full));
    }
  }
  return out;
}

function fileToSlug(relPath: string): string[] {
  const noExt = relPath.replace(/\.(?:mdx|md)$/, '');
  const parts = noExt.split(path.sep).filter(Boolean);
  if (parts[parts.length - 1] === 'index') parts.pop();
  return parts;
}

function loadSectionPages(contentRoot: string, section: 'docs' | 'blog'): DocPage[] {
  const dir = path.join(contentRoot, section);
  if (!existsSync(dir)) return [];
  const files = walkMarkdownFiles(dir);
  const pages: DocPage[] = [];

  for (const relPath of files) {
    const raw = readFileSync(path.join(dir, relPath), 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const slug = fileToSlug(relPath);
    const url = slug.length === 0 ? `/${section}` : `/${section}/${slug.join('/')}`;
    const h1Match = /^#\s+(.+)$/m.exec(body);
    const title = data.title || h1Match?.[1]?.trim() || titleFromSlug(slug);
    const description = data.description || '';
    const { html, headings } = renderMdxToHtml(body);
    pages.push({
      slug,
      url,
      relPath,
      title,
      description,
      bodyMd: body,
      html,
      headings,
      date: data.date,
      author: data.author,
      section,
    });
  }
  return pages;
}

function buildNavTree(
  docsDir: string,
  prefix: string[],
  pageByUrl: Map<string, DocPage>,
): NavNode[] {
  if (!existsSync(docsDir)) return [];
  const metaPath = path.join(docsDir, 'meta.json');
  let metaPages: string[] | undefined;
  if (existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(readFileSync(metaPath, 'utf8')) as { pages?: string[] };
      if (Array.isArray(parsed.pages)) metaPages = parsed.pages;
    } catch {
      /* ignore malformed meta.json */
    }
  }

  const entries = readdirSync(docsDir, { withFileTypes: true });
  const entryNames = new Set<string>();
  const isDir = new Set<string>();
  for (const e of entries) {
    if (e.isDirectory()) {
      entryNames.add(e.name);
      isDir.add(e.name);
    } else if (e.isFile() && /\.(?:mdx|md)$/.test(e.name)) {
      entryNames.add(e.name.replace(/\.(?:mdx|md)$/, ''));
    }
  }

  const order: string[] = [];
  const seen = new Set<string>();

  if (metaPages) {
    for (const item of metaPages) {
      if (item === '...') {
        for (const name of Array.from(entryNames).sort()) {
          if (!seen.has(name) && !metaPages.includes(name)) {
            order.push(name);
            seen.add(name);
          }
        }
      } else {
        order.push(item);
        seen.add(item);
      }
    }
  }

  // Always include remaining files/folders not explicitly listed
  const remaining = Array.from(entryNames)
    .filter((n) => !seen.has(n))
    .sort((a, b) => (a === 'index' ? -1 : b === 'index' ? 1 : a.localeCompare(b)));
  order.push(...remaining);

  const nodes: NavNode[] = [];
  for (const item of order) {
    const sepMatch = /^---(.*)---$/.exec(item);
    if (sepMatch) {
      const title = sepMatch[1]!.trim();
      if (title) nodes.push({ kind: 'separator', title });
      continue;
    }
    const extMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(item);
    if (extMatch) {
      nodes.push({ kind: 'link', title: extMatch[1]!, url: extMatch[2]!, external: true });
      continue;
    }
    if (item.startsWith('!')) continue;
    const clean = item.replace(/^\.\.\./, '');
    if (isDir.has(clean)) {
      const subDir = path.join(docsDir, clean);
      const subPrefix = [...prefix, clean];
      const subUrl = `/docs/${subPrefix.join('/')}`;
      let folderTitle = titleFromSlug([clean]);
      const subMetaPath = path.join(subDir, 'meta.json');
      if (existsSync(subMetaPath)) {
        try {
          const parsed = JSON.parse(readFileSync(subMetaPath, 'utf8')) as { title?: string };
          if (parsed.title) folderTitle = parsed.title;
        } catch {
          /* ignore */
        }
      }
      const indexPage = pageByUrl.get(subUrl);
      const children = buildNavTree(subDir, subPrefix, pageByUrl);
      if (children.length > 0 || indexPage) {
        nodes.push({
          kind: 'folder',
          title: folderTitle,
          url: indexPage?.url,
          children,
        });
      }
    } else if (entryNames.has(clean)) {
      const slug = clean === 'index' ? prefix : [...prefix, clean];
      const url = slug.length === 0 ? '/docs' : `/docs/${slug.join('/')}`;
      const page = pageByUrl.get(url);
      if (page) {
        nodes.push({ kind: 'link', title: page.title, url: page.url });
      }
    }
  }
  return nodes;
}

function flattenNavLinks(nodes: NavNode[], out: Array<{ title: string; url: string }> = []) {
  for (const n of nodes) {
    if (n.kind === 'link' && !n.external) out.push({ title: n.title, url: n.url });
    else if (n.kind === 'folder') {
      if (n.url) out.push({ title: n.title, url: n.url });
      flattenNavLinks(n.children, out);
    }
  }
  return out;
}

function renderNavNodes(nodes: NavNode[], activeUrl: string): string {
  return nodes
    .map((n) => {
      if (n.kind === 'separator') {
        return `<div class="hd-nav-sep">${escHtml(n.title)}</div>`;
      }
      if (n.kind === 'link') {
        const active = n.url === activeUrl ? ' active' : '';
        const target = n.external ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="hd-nav-link${active}" href="${escHtml(n.url)}"${target}>${escHtml(n.title)}</a>`;
      }
      const head = n.url
        ? `<a class="hd-nav-folder${n.url === activeUrl ? ' active' : ''}" href="${escHtml(n.url)}">${escHtml(n.title)}</a>`
        : `<div class="hd-nav-folder">${escHtml(n.title)}</div>`;
      return `<div class="hd-nav-group">${head}<div class="hd-nav-children">${renderNavNodes(n.children, activeUrl)}</div></div>`;
    })
    .join('\n');
}

function renderHeader(site: SiteConfig, hasBlog: boolean, currentPath: string): string {
  const navLinks = site.nav ?? [
    { label: 'Docs', href: '/docs' },
    ...(hasBlog ? [{ label: 'Blog', href: '/blog' }] : []),
    ...(site.repoUrl ? [{ label: 'Source', href: site.repoUrl }] : []),
  ];
  const linksHtml = navLinks
    .map((l) => {
      const ext = l.href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
      const cur = currentPath === l.href ? ' aria-current="page"' : '';
      return `<a href="${escHtml(l.href)}"${ext}${cur}>${escHtml(l.label)}</a>`;
    })
    .join('');

  return `<header class="hd-header">
  <div style="display:flex;align-items:center;gap:14px;">
    <button type="button" id="hd-menu-toggle" class="hd-btn hd-menu-btn" aria-label="Menu">Menu</button>
    <a class="hd-brand" href="/"><span class="hd-brand-mark">H</span><span>${escHtml(site.name)}</span></a>
    <nav class="hd-nav">${linksHtml}</nav>
  </div>
  <div class="hd-actions">
    <button type="button" id="hd-search-open" class="hd-btn" aria-label="Search">Search <span class="hd-kbd">⌘K</span></button>
    <button type="button" id="hd-theme-toggle" class="hd-btn" aria-label="Toggle theme">Theme</button>
  </div>
</header>`;
}

function renderSearchModal(): string {
  return `<div id="hd-search-backdrop" class="hd-search-backdrop" role="dialog" aria-modal="true" aria-label="Search documentation">
  <div class="hd-search-box">
    <input id="hd-search-input" class="hd-search-input" type="search" placeholder="Search documentation..." autocomplete="off" />
    <div id="hd-search-results" class="hd-search-results"></div>
  </div>
</div>`;
}

function renderFooter(site: SiteConfig): string {
  return `<footer class="hd-footer">
  <span>${escHtml(site.name)} · Hanzo AI, Inc. · San Francisco, CA</span>
  <span style="display:flex;gap:16px;">
    <a href="/llms.txt">llms.txt</a>
    <a href="https://docs.hanzo.ai">docs.hanzo.ai</a>
    <a href="https://hanzo.ai">hanzo.ai</a>
  </span>
</footer>`;
}

function wrapDocument(opts: {
  site: SiteConfig;
  title: string;
  description: string;
  canonicalPath: string;
  body: string;
  assets: { jsPath: string; cssPath: string };
  markdownTwin?: string;
}): string {
  const canonical = `${opts.site.url.replace(/\/$/, '')}${opts.canonicalPath}`;
  const mdLink = opts.markdownTwin
    ? `\n  <link rel="alternate" type="text/markdown" href="${escHtml(opts.markdownTwin)}" />`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(opts.title)}</title>
  <meta name="description" content="${escHtml(opts.description)}" />
  <link rel="canonical" href="${escHtml(canonical)}" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt" />${mdLink}
  <link rel="stylesheet" href="${escHtml(opts.assets.cssPath)}" />
</head>
<body>
${opts.body}
${renderSearchModal()}
<script type="module" src="${escHtml(opts.assets.jsPath)}"></script>
</body>
</html>
`;
}

export async function bundleSharedAssets(): Promise<BundledAssets> {
  const jsBuild = await Bun.build({
    entrypoints: [path.join(SCRIPT_DIR, 'docs-client.ts')],
    target: 'browser',
    format: 'esm',
    minify: true,
    naming: 'app-[hash].[ext]',
    write: false,
  });
  if (!jsBuild.success || jsBuild.outputs.length === 0) {
    for (const log of jsBuild.logs) console.error(log);
    throw new Error('Failed to bundle docs-client.ts');
  }
  const jsOut = jsBuild.outputs[0]!;
  const jsContent = new Uint8Array(await jsOut.arrayBuffer());
  const jsFileName = path.basename(jsOut.path);

  const cssBuild = await Bun.build({
    entrypoints: [path.join(SCRIPT_DIR, 'docs-styles.css')],
    target: 'browser',
    minify: true,
    naming: 'app-[hash].[ext]',
    write: false,
  });
  if (!cssBuild.success || cssBuild.outputs.length === 0) {
    for (const log of cssBuild.logs) console.error(log);
    throw new Error('Failed to bundle docs-styles.css');
  }
  const cssOut = cssBuild.outputs[0]!;
  const cssContent = new Uint8Array(await cssOut.arrayBuffer());
  const cssFileName = path.basename(cssOut.path);

  return { jsFileName, jsContent, cssFileName, cssContent };
}

export async function buildSite(appDir: string, sharedAssets?: BundledAssets): Promise<{
  app: string;
  pages: number;
  elapsedMs: number;
}> {
  const t0 = performance.now();
  const absDir = path.resolve(appDir);
  const appName = path.basename(absDir);
  const outDir = path.join(absDir, 'out');
  const assetsDir = path.join(outDir, 'assets');
  const contentDir = path.join(absDir, 'content');

  const siteJsonPath = path.join(absDir, 'site.json');
  const site: SiteConfig = existsSync(siteJsonPath)
    ? (JSON.parse(readFileSync(siteJsonPath, 'utf8')) as SiteConfig)
    : {
        name: appName,
        title: appName,
        description: `${appName} documentation`,
        url: `https://docs.hanzo.ai`,
      };

  const bundled = sharedAssets ?? (await bundleSharedAssets());

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(assetsDir, { recursive: true });

  writeFileSync(path.join(assetsDir, bundled.jsFileName), bundled.jsContent);
  writeFileSync(path.join(assetsDir, bundled.cssFileName), bundled.cssContent);

  const assetRefs = {
    jsPath: `/assets/${bundled.jsFileName}`,
    cssPath: `/assets/${bundled.cssFileName}`,
  };

  // Copy static assets from public/, assets/, and root favicons
  if (existsSync(path.join(absDir, 'public'))) {
    cpSync(path.join(absDir, 'public'), outDir, { recursive: true });
  }
  if (existsSync(path.join(absDir, 'assets'))) {
    cpSync(path.join(absDir, 'assets'), path.join(outDir, 'static-assets'), { recursive: true });
  }
  for (const f of ['favicon.ico', 'favicon.svg', 'favicon.png']) {
    const src = path.join(absDir, f);
    if (existsSync(src) && statSync(src).isFile()) {
      copyFileSync(src, path.join(outDir, f));
    }
  }

  const docsPages = loadSectionPages(contentDir, 'docs');
  const blogPages = loadSectionPages(contentDir, 'blog').sort((a, b) =>
    (b.date ?? '').localeCompare(a.date ?? ''),
  );
  const hasBlog = blogPages.length > 0;

  // Ensure /docs root page always exists even for landing-focused sites
  if (!docsPages.some((p) => p.url === '/docs')) {
    const fallbackMd = `# ${site.title}\n\n${site.description}\n`;
    const rendered = renderMdxToHtml(fallbackMd);
    docsPages.unshift({
      slug: [],
      url: '/docs',
      relPath: 'index.md',
      title: site.name,
      description: site.description,
      bodyMd: fallbackMd,
      html: rendered.html,
      headings: rendered.headings,
      section: 'docs',
    });
  }

  const pageByUrl = new Map<string, DocPage>(docsPages.map((p) => [p.url, p]));
  const navTree = buildNavTree(path.join(contentDir, 'docs'), [], pageByUrl);
  const flatNav = flattenNavLinks(navTree);
  const uniqueFlat = flatNav.filter((item, i, arr) => arr.findIndex((x) => x.url === item.url) === i);

  // Render all docs pages + markdown twins
  for (const page of docsPages) {
    const idx = uniqueFlat.findIndex((x) => x.url === page.url);
    const prev = idx > 0 ? uniqueFlat[idx - 1] : undefined;
    const next = idx >= 0 && idx < uniqueFlat.length - 1 ? uniqueFlat[idx + 1] : undefined;

    const crumbs: Array<{ label: string; href?: string }> = [{ label: 'Docs', href: '/docs' }];
    for (let i = 0; i < page.slug.length; i++) {
      const partUrl = `/docs/${page.slug.slice(0, i + 1).join('/')}`;
      const partPage = pageByUrl.get(partUrl);
      crumbs.push({
        label: partPage?.title ?? titleFromSlug([page.slug[i]!]),
        href: i < page.slug.length - 1 && partPage ? partUrl : undefined,
      });
    }

    const twinUrl = `${page.url}.md`;
    const tocHtml =
      page.headings.length > 0
        ? `<aside class="hd-toc"><div class="hd-toc-title">On this page</div>${page.headings
            .map((h) => `<a class="depth-${h.depth}" href="#${escHtml(h.id)}">${escHtml(h.text)}</a>`)
            .join('')}</aside>`
        : '<aside class="hd-toc"></aside>';

    const pagerHtml =
      prev || next
        ? `<nav class="hd-pager">
            ${prev ? `<a href="${escHtml(prev.url)}"><span class="hd-pager-label">Previous</span><span class="hd-pager-title">${escHtml(prev.title)}</span></a>` : ''}
            ${next ? `<a class="hd-pager-next" href="${escHtml(next.url)}"><span class="hd-pager-label">Next</span><span class="hd-pager-title">${escHtml(next.title)}</span></a>` : ''}
          </nav>`
        : '';

    const body = `${renderHeader(site, hasBlog, '/docs')}
<div class="hd-layout">
  <aside id="hd-sidebar" class="hd-sidebar">${renderNavNodes(navTree, page.url)}</aside>
  <main class="hd-main">
    <div class="hd-crumbs">${crumbs.map((c) => (c.href ? `<a href="${escHtml(c.href)}">${escHtml(c.label)}</a>` : `<span>${escHtml(c.label)}</span>`)).join(' <span>/</span> ')}</div>
    <div class="hd-page-head">
      <h1 class="hd-page-title">${escHtml(page.title)}</h1>
      ${page.description ? `<p class="hd-page-desc">${escHtml(page.description)}</p>` : ''}
      <div class="hd-page-meta"><a href="${escHtml(twinUrl)}">View Markdown</a></div>
    </div>
    <article class="hd-prose">${page.html}</article>
    ${pagerHtml}
  </main>
  ${tocHtml}
</div>
${renderFooter(site)}`;

    const pageOutDir =
      page.slug.length === 0 ? path.join(outDir, 'docs') : path.join(outDir, 'docs', ...page.slug);
    mkdirSync(pageOutDir, { recursive: true });
    writeFileSync(
      path.join(pageOutDir, 'index.html'),
      wrapDocument({
        site,
        title: `${page.title} | ${site.name}`,
        description: page.description || site.description,
        canonicalPath: page.url,
        body,
        assets: assetRefs,
        markdownTwin: twinUrl,
      }),
    );

    // Markdown twin
    const mdOutPath =
      page.slug.length === 0
        ? path.join(outDir, 'docs.md')
        : path.join(outDir, 'docs', `${page.slug.join('/')}.md`);
    mkdirSync(path.dirname(mdOutPath), { recursive: true });
    writeFileSync(mdOutPath, `# ${page.title}\n\n${page.description ? `${page.description}\n\n` : ''}${page.bodyMd}`);
  }

  // Render blog routes if present
  if (hasBlog) {
    const blogCards = blogPages
      .map(
        (p) =>
          `<a class="hd-card" href="${escHtml(p.url)}"><div class="hd-card-title">${escHtml(p.title)}</div>${p.date ? `<div style="font-size:12px;color:var(--fg-muted);margin-bottom:4px;">${escHtml(p.date)}</div>` : ''}<div class="hd-card-desc">${escHtml(p.description)}</div></a>`,
      )
      .join('');
    const blogIndexBody = `${renderHeader(site, hasBlog, '/blog')}
<main class="hd-hero">
  <h1>${escHtml(site.name)} Blog</h1>
  <p class="hd-hero-desc">${escHtml(site.description)}</p>
  <div class="hd-cards">${blogCards}</div>
</main>
${renderFooter(site)}`;
    mkdirSync(path.join(outDir, 'blog'), { recursive: true });
    writeFileSync(
      path.join(outDir, 'blog', 'index.html'),
      wrapDocument({
        site,
        title: `Blog | ${site.name}`,
        description: site.description,
        canonicalPath: '/blog',
        body: blogIndexBody,
        assets: assetRefs,
      }),
    );

    for (const post of blogPages) {
      const postBody = `${renderHeader(site, hasBlog, '/blog')}
<main class="hd-main">
  <div class="hd-crumbs"><a href="/blog">Blog</a> <span>/</span> <span>${escHtml(post.title)}</span></div>
  <div class="hd-page-head">
    <h1 class="hd-page-title">${escHtml(post.title)}</h1>
    ${post.description ? `<p class="hd-page-desc">${escHtml(post.description)}</p>` : ''}
    ${post.date || post.author ? `<div class="hd-page-meta">${escHtml([post.author, post.date].filter(Boolean).join(' · '))}</div>` : ''}
  </div>
  <article class="hd-prose">${post.html}</article>
</main>
${renderFooter(site)}`;
      const postDir = path.join(outDir, 'blog', ...post.slug);
      mkdirSync(postDir, { recursive: true });
      writeFileSync(
        path.join(postDir, 'index.html'),
        wrapDocument({
          site,
          title: `${post.title} | ${site.name}`,
          description: post.description || site.description,
          canonicalPath: post.url,
          body: postBody,
          assets: assetRefs,
        }),
      );
    }
  }

  // Render landing page /
  const topCards =
    site.features && site.features.length > 0
      ? site.features
      : docsPages.slice(0, 12).map((p) => ({
          title: p.title,
          description: p.description || `Read ${p.title} documentation.`,
          href: p.url,
        }));

  const statsHtml =
    site.stats && site.stats.length > 0
      ? `<div class="hd-stats">${site.stats
          .map(
            (s) =>
              `<div class="hd-stat"><div class="hd-stat-val">${escHtml(s.value)}</div><div class="hd-stat-lbl">${escHtml(s.label)}</div></div>`,
          )
          .join('')}</div>`
      : '';

  const primaryCta = site.cta ?? {
    label: 'Read Documentation',
    href: '/docs',
    ...(site.repoUrl ? { secondaryLabel: 'View Source', secondaryHref: site.repoUrl } : {}),
  };

  const landingBody = `${renderHeader(site, hasBlog, '/')}
<main class="hd-hero">
  ${site.badge ? `<div class="hd-hero-badge">${escHtml(site.badge)}</div>` : ''}
  <h1>${escHtml(site.title)}</h1>
  <p class="hd-hero-desc">${escHtml(site.description)}</p>
  <div class="hd-hero-cta">
    <a class="hd-cta-primary" href="${escHtml(primaryCta.href)}">${escHtml(primaryCta.label)}</a>
    ${primaryCta.secondaryLabel && primaryCta.secondaryHref ? `<a class="hd-cta-secondary" href="${escHtml(primaryCta.secondaryHref)}">${escHtml(primaryCta.secondaryLabel)}</a>` : ''}
  </div>
  ${statsHtml}
  <div class="hd-cards">${topCards
    .map(
      (c) =>
        `<a class="hd-card" href="${escHtml(c.href ?? '/docs')}"><div class="hd-card-title">${escHtml(c.title)}</div><div class="hd-card-desc">${escHtml(c.description)}</div></a>`,
    )
    .join('')}</div>
</main>
${renderFooter(site)}`;

  writeFileSync(
    path.join(outDir, 'index.html'),
    wrapDocument({
      site,
      title: site.title,
      description: site.description,
      canonicalPath: '/',
      body: landingBody,
      assets: assetRefs,
    }),
  );

  // 404.html
  const notFoundBody = `${renderHeader(site, hasBlog, '/404')}
<main class="hd-hero">
  <h1>Page not found</h1>
  <p class="hd-hero-desc">The page you requested does not exist on ${escHtml(site.name)}.</p>
  <div class="hd-hero-cta"><a class="hd-cta-primary" href="/docs">Go to Documentation</a></div>
</main>
${renderFooter(site)}`;
  writeFileSync(
    path.join(outDir, '404.html'),
    wrapDocument({
      site,
      title: `Not Found | ${site.name}`,
      description: 'Page not found',
      canonicalPath: '/404',
      body: notFoundBody,
      assets: assetRefs,
    }),
  );

  // Search index, llms.txt, llms-full.txt, sitemap.xml, robots.txt
  const allPages = [...docsPages, ...blogPages];
  const searchData = allPages.map((p) => ({
    url: p.url,
    title: p.title,
    description: p.description,
    headings: p.headings.map((h) => h.text),
    excerpt: p.bodyMd.replace(/[#`*_\[\]()<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220),
  }));
  writeFileSync(path.join(outDir, 'search.json'), JSON.stringify(searchData));

  const baseUrl = site.url.replace(/\/$/, '');
  const llmsTxt = [
    `# ${site.title}`,
    '',
    `> ${site.description}`,
    '',
    '## Documentation',
    ...allPages.map((p) => `- [${p.title}](${baseUrl}${p.url}): ${p.description || p.title}`),
    '',
  ].join('\n');
  writeFileSync(path.join(outDir, 'llms.txt'), llmsTxt);
  writeFileSync(
    path.join(outDir, 'llms-full.txt'),
    allPages.map((p) => `# ${p.title}\nURL: ${baseUrl}${p.url}\n\n${p.bodyMd}`).join('\n\n---\n\n'),
  );

  const sitemapUrls = ['/', ...allPages.map((p) => p.url)];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls
    .map((u) => `  <url><loc>${escHtml(`${baseUrl}${u}`)}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  writeFileSync(path.join(outDir, 'sitemap.xml'), sitemapXml);
  writeFileSync(path.join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);

  return {
    app: appName,
    pages: allPages.length + 2,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

if (import.meta.main) {
  const arg = process.argv[2];
  if (!arg) {
    console.error('Usage: bun scripts/build-docs.ts <app-dir> | --all');
    process.exit(1);
  }

  const t0 = performance.now();
  const shared = await bundleSharedAssets();

  if (arg === '--all') {
    const appsDir = path.join(REPO_ROOT, 'apps');
    const secondaryApps = readdirSync(appsDir)
      .filter((name) => name !== 'docs' && statSync(path.join(appsDir, name)).isDirectory())
      .sort();

    const results = await Promise.all(
      secondaryApps.map((name) => buildSite(path.join(appsDir, name), shared)),
    );
    const totalPages = results.reduce((sum, r) => sum + r.pages, 0);
    const elapsed = Math.round(performance.now() - t0);
    console.log(
      `[build-docs] Built ${results.length} sites (${totalPages} pages) in ${elapsed}ms`,
    );
  } else {
    const res = await buildSite(arg, shared);
    console.log(`[build-docs] Built ${res.app} (${res.pages} pages) in ${res.elapsedMs}ms -> out/`);
  }
}
