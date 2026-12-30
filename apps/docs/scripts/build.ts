#!/usr/bin/env bun
/**
 * Pure Bun static site builder for hanzoai/docs (https://docs.hanzo.ai/).
 * Zero Next.js, zero esbuild. Uses Bun.build() + worker_threads pools for
 * ~3,500+ MDX docs pages.
 */
import type { BunPlugin } from 'bun';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path, { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { generateCollections } from './gen-collections.ts';
import { buildHtmlDocument, type AssetPaths } from './html-doc.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'out');
const ASSETS = join(OUT, 'assets');
const SSR_DIR = join(ROOT, '.build-ssr');

process.chdir(ROOT);

const t0 = performance.now();
const cpuCount = os.cpus().length;
const defaultWorkers = Math.max(2, Math.min(8, Math.floor(cpuCount * 0.5)));
const requestedWorkers = Number(process.env.HANZO_DOCS_WORKERS);
const workerLimit =
  Number.isFinite(requestedWorkers) && requestedWorkers >= 1
    ? Math.floor(requestedWorkers)
    : defaultWorkers;
const MDX_WORKERS = workerLimit;
const RENDER_WORKERS = workerLimit;

const EMPTY_PROJECT_MODULE = join(ROOT, 'lib/empty-project-module.ts');

const PARTS_ALIAS: Record<string, string> = {
  'fumadocs-ui/components/callout': join(ROOT, 'components/mdx/blocks.tsx'),
  'fumadocs-ui/components/tabs': join(ROOT, 'components/mdx/tabs.tsx'),
  '@hanzo/docs-ui/components/callout': join(ROOT, 'components/mdx/blocks.tsx'),
  '@hanzo/docs-ui/components/tabs': join(ROOT, 'components/mdx/tabs.tsx'),
  '@hanzo/docs-base-ui/components/card': join(ROOT, 'components/mdx/blocks.tsx'),
};

const COLLECTIONS_ALIAS: Record<string, string> = {
  'collections/server': join(ROOT, '.docs/server.ts'),
  'collections/browser': join(ROOT, '.docs/browser.ts'),
  'collections/dynamic': join(ROOT, '.docs/dynamic.ts'),
  '@hanzo/mdx:collections/server': join(ROOT, '.docs/server.ts'),
  '@hanzo/mdx:collections/browser': join(ROOT, '.docs/browser.ts'),
  '@hanzo/mdx:collections/dynamic': join(ROOT, '.docs/dynamic.ts'),
};

const FOREIGN_PREFIXES = [
  '@docusaurus',
  '@theme',
  'nextra',
  '@mintlify',
  '@hanzo/icons',
  '/snippets',
  '/src/components',
  '@site',
];

const WEB_EXTS = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js'];
const ALL_EXTS = [...WEB_EXTS, '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];

function tryResolveFile(basePath: string): string | null {
  if (existsSync(basePath) && statSync(basePath).isFile()) return basePath;
  for (const ext of ALL_EXTS) {
    const p = basePath + ext;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  if (existsSync(basePath) && statSync(basePath).isDirectory()) {
    for (const ext of ALL_EXTS) {
      const p = join(basePath, 'index' + ext);
      if (existsSync(p) && statSync(p).isFile()) return p;
    }
  }
  return null;
}

const rnWebShimPlugin: BunPlugin = {
  name: 'rn-web-shim',
  setup(build) {
    build.onResolve({ filter: /^@react-native\/assets-registry\/registry$/ }, (args) => ({
      path: args.path,
      namespace: 'rn-shim',
    }));
    build.onLoad({ filter: /.*/, namespace: 'rn-shim' }, () => ({
      contents:
        'export function getAssetByID() { return null; } export function registerAsset() { return 1; }',
      loader: 'js',
    }));

    build.onResolve({ filter: /^react-native$/ }, () => ({
      path: Bun.resolveSync('react-native-web', ROOT),
    }));

    // Static aliases (collections/* and MDX part shims)
    const allAliases: Record<string, string> = { ...COLLECTIONS_ALIAS, ...PARTS_ALIAS };
    build.onResolve({ filter: /^(?:collections\/|@hanzo\/mdx:collections\/|fumadocs-ui\/components\/|@hanzo\/docs-ui\/components\/|@hanzo\/docs-base-ui\/components\/)/ }, (args) => {
      const mapped = allAliases[args.path];
      if (mapped) return { path: mapped };
      return undefined;
    });

    // Prefer .web.{tsx,ts,js} for relative imports when present (React Native Web / @hanzo/gui)
    build.onResolve({ filter: /^\.\.?\/[^?]+$/ }, (args) => {
      if (args.namespace !== 'file' && args.namespace !== '') return undefined;
      const base = resolve(args.resolveDir, args.path);
      for (const ext of WEB_EXTS) {
        const candidate = base + ext;
        if (existsSync(candidate) && statSync(candidate).isFile()) {
          return { path: candidate };
        }
      }
      return undefined;
    });
  },
};

const emptyCssPlugin: BunPlugin = {
  name: 'empty-css-ssr',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, () => ({
      contents: '',
      loader: 'js',
    }));
  },
};

const projectDocsFallbackPlugin: BunPlugin = {
  name: 'project-docs-fallback',
  setup(build) {
    build.onResolve(
      {
        filter:
          /^(@docusaurus|@theme|nextra|@mintlify|@hanzo\/icons|@site|\/snippets|\/src\/components)(\/|$)/,
      },
      () => ({ path: EMPTY_PROJECT_MODULE }),
    );

    // Handle relative & unknown imports originating from virtual fumadocs-mdx modules
    build.onResolve({ filter: /.*/, namespace: 'fumadocs-mdx' }, (args) => {
      if (args.path.includes('?collection=')) return undefined;
      if (
        args.path.startsWith('react') ||
        args.path.startsWith('@hanzo/docs') ||
        args.path.startsWith('@hanzo/gui') ||
        args.path.startsWith('@hanzo/ui') ||
        args.path.startsWith('node:')
      ) {
        return undefined;
      }
      if (args.path.startsWith('@/')) {
        const resolved = tryResolveFile(join(ROOT, args.path.slice(2)));
        return { path: resolved ?? EMPTY_PROJECT_MODULE };
      }
      if (args.path.startsWith('.') || args.path.startsWith('/')) {
        const importerFile = args.importer.split('?')[0]!;
        const base = args.path.startsWith('/')
          ? join(ROOT, args.path.slice(1))
          : resolve(dirname(importerFile), args.path);
        const resolved = tryResolveFile(base);
        if (resolved) return { path: resolved };
        if (
          importerFile.includes('/content/docs/projects/') ||
          importerFile.includes('/content/docs/services/')
        ) {
          return { path: EMPTY_PROJECT_MODULE };
        }
        return undefined;
      }
      if (FOREIGN_PREFIXES.some((p) => args.path.startsWith(p))) {
        return { path: EMPTY_PROJECT_MODULE };
      }
      const importerFile = args.importer.split('?')[0]!;
      try {
        return { path: Bun.resolveSync(args.path, dirname(importerFile)) };
      } catch {
        if (
          importerFile.includes('/content/docs/projects/') ||
          importerFile.includes('/content/docs/services/')
        ) {
          return { path: EMPTY_PROJECT_MODULE };
        }
        return undefined;
      }
    });
  },
};

interface MdxWorkerPool {
  compile(kind: 'mdx' | 'meta', filePath: string, query: string): Promise<{ code: string; moduleType: string }>;
  close(): Promise<void>;
}

async function createMdxWorkerPool(count: number): Promise<MdxWorkerPool> {
  const workers: Worker[] = [];
  const pending = new Map<
    number,
    { resolve: (v: { code: string; moduleType: string }) => void; reject: (e: Error) => void }
  >();
  let nextId = 1;
  let rr = 0;

  const readyPromises: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    const w = new Worker(new URL('./mdx-worker.ts', import.meta.url), {
      workerData: {
        root: ROOT,
        configPath: join(ROOT, 'source.config.ts'),
        outDir: join(ROOT, '.docs'),
      },
    });
    readyPromises.push(
      new Promise<void>((res, rej) => {
        const onMsg = (msg: { ready?: boolean; id?: number; code?: string; moduleType?: string; error?: string }) => {
          if (msg.ready) {
            res();
            return;
          }
          if (msg.id != null) {
            const p = pending.get(msg.id);
            if (!p) return;
            pending.delete(msg.id);
            if (msg.error) p.reject(new Error(msg.error));
            else p.resolve({ code: msg.code ?? '', moduleType: msg.moduleType ?? 'js' });
          }
        };
        w.on('message', onMsg);
        w.on('error', rej);
      }),
    );
    workers.push(w);
  }
  await Promise.all(readyPromises);

  return {
    compile(kind, filePath, query) {
      const id = nextId++;
      const w = workers[rr++ % workers.length]!;
      return new Promise((resolveFn, rejectFn) => {
        pending.set(id, { resolve: resolveFn, reject: rejectFn });
        w.postMessage({ id, kind, filePath, query });
      });
    },
    async close() {
      await Promise.all(workers.map((w) => w.terminate()));
    },
  };
}

// =========================================================================
// Stage 1: Generate .docs/ collections (zero Next.js, pure Bun)
// =========================================================================
console.log('[build] 1/6 generating .docs collections...');
const t1 = performance.now();
await generateCollections();
console.log(`[build] 1/6 collections ready in ${Math.round(performance.now() - t1)}ms`);

// =========================================================================
// Stage 2: Build split ESM SSR bundle with Bun.build() + parallel MDX pool
// =========================================================================
console.log(`[build] 2/6 compiling MDX & SSR bundle (${MDX_WORKERS} workers)...`);
const t2 = performance.now();
rmSync(SSR_DIR, { recursive: true, force: true });
mkdirSync(SSR_DIR, { recursive: true });

const mdxPool = await createMdxWorkerPool(MDX_WORKERS);

let mdxCompiledCount = 0;
let frontmatterCount = 0;

const fumadocsMdxPoolPlugin: BunPlugin = {
  name: 'bun-mdx-pool',
  setup(build) {
    build.onResolve({ filter: /\?collection=/ }, (args) => {
      const qIdx = args.path.indexOf('?');
      const relPath = args.path.slice(0, qIdx);
      const query = args.path.slice(qIdx);
      const baseDir = args.resolveDir || dirname(args.importer.split('?')[0]!);
      const absPath = resolve(baseDir, relPath);
      const isMeta = absPath.endsWith('.json') || absPath.endsWith('.yaml') || absPath.endsWith('.yml');
      return {
        path: `${absPath}${query}`,
        namespace: isMeta ? 'fumadocs-meta' : 'fumadocs-mdx',
      };
    });

    build.onLoad({ filter: /.*/, namespace: 'fumadocs-meta' }, async (args) => {
      const qIdx = args.path.indexOf('?');
      const absPath = qIdx >= 0 ? args.path.slice(0, qIdx) : args.path;
      const query = qIdx >= 0 ? args.path.slice(qIdx) : '';
      const res = await mdxPool.compile('meta', absPath, query);
      return {
        contents: res.code,
        loader: res.moduleType === 'json' ? 'json' : 'js',
      };
    });

    build.onLoad({ filter: /.*/, namespace: 'fumadocs-mdx' }, async (args) => {
      const qIdx = args.path.indexOf('?');
      const absPath = qIdx >= 0 ? args.path.slice(0, qIdx) : args.path;
      const query = qIdx >= 0 ? args.path.slice(qIdx) : '';
      const isFm = query.includes('only=frontmatter');
      try {
        const res = await mdxPool.compile('mdx', absPath, query);
        if (isFm) frontmatterCount++;
        else mdxCompiledCount++;
        return {
          contents: res.code,
          loader: 'jsx',
        };
      } catch (err) {
        if (absPath.includes('/content/docs/projects/') || absPath.includes('/content/docs/services/')) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[mdx] fallback for ${path.relative(ROOT, absPath)}: ${msg.split('\n')[0]}`);
          return {
            contents: isFm
              ? `export const frontmatter = { title: ${JSON.stringify(path.basename(absPath, path.extname(absPath)))} };`
              : `export const frontmatter = {}; export const toc = []; export const structuredData = { headings: [], contents: [] }; export const _markdown = ''; export default function Fallback(){ return null; }`,
            loader: 'jsx',
          };
        }
        throw err;
      }
    });
  },
};

const SSR_EXTERNALS = [
  'react',
  'react-dom',
  'react-dom/*',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'shiki',
  'shiki/*',
  '@shikijs/*',
  'flexsearch',
  'flexsearch/*',
  'feed',
  'katex',
  'mermaid',
  'unified',
  'remark',
  'remark-*',
  'rehype-*',
  'unist-*',
  'hast-*',
  'mdast-*',
  'vfile',
  'zod',
  'yaml',
  'js-yaml',
  'jszip',
  '@hanzo/docs-epub',
  '@takumi-rs/image-response',
  'oxc-transform',
  'ts-morph',
  'typescript',
  'octokit',
  'ai',
  '@ai-sdk/*',
  'node:*',
];

const publicEnv: Record<string, string> = {
  NODE_ENV: 'production',
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || 'https://docs.hanzo.ai',
  NEXT_PUBLIC_HANZO_IAM_URL: process.env.NEXT_PUBLIC_HANZO_IAM_URL || 'https://hanzo.id',
};

const define: Record<string, string> = {
  __DEV__: 'false',
  'process.env.NODE_ENV': '"production"',
};
for (const [k, v] of Object.entries(publicEnv)) {
  define[`process.env.${k}`] = JSON.stringify(v);
}

try {
  const ssrResult = await Bun.build({
    entrypoints: [join(ROOT, 'app/ssr-entry.tsx')],
    outdir: SSR_DIR,
    target: 'bun',
    format: 'esm',
    splitting: true,
    naming: {
      entry: '[name].[ext]',
      chunk: 'chunks/[name]-[hash].[ext]',
      asset: 'assets/[name]-[hash].[ext]',
    },
    external: SSR_EXTERNALS,
    plugins: [emptyCssPlugin, rnWebShimPlugin, fumadocsMdxPoolPlugin, projectDocsFallbackPlugin],
    define,
  });
  if (!ssrResult.success) {
    for (const log of ssrResult.logs) console.error(log);
    throw new Error('SSR Bun.build() failed');
  }
} finally {
  await mdxPool.close();
}

writeFileSync(join(SSR_DIR, 'package.json'), '{"type":"module"}\n');
console.log(
  `[build] 2/6 SSR bundle built (${mdxCompiledCount} MDX, ${frontmatterCount} frontmatter) in ${Math.round(performance.now() - t2)}ms`,
);

// =========================================================================
// Stage 3: Load SSR entry metadata & emit client-tree.json + prepare out/
// =========================================================================
console.log('[build] 3/6 loading tree & building client bundle...');
const t3 = performance.now();
const ssrEntryPath = join(SSR_DIR, 'ssr-entry.js');
const ssr = (await import(pathToFileURL(ssrEntryPath).href)) as typeof import('../app/ssr-entry.tsx');
await ssr.initSyncHighlighter();

const clientTreeJsonPath = join(SSR_DIR, 'client-tree.json');
writeFileSync(clientTreeJsonPath, JSON.stringify(ssr.getSerializedClientTree()));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });

if (existsSync(join(ROOT, 'public'))) {
  cpSync(join(ROOT, 'public'), OUT, { recursive: true });
}
for (const icon of ['favicon.ico', 'icon.svg', 'apple-icon.png']) {
  const src = join(ROOT, 'app', icon);
  if (existsSync(src)) copyFileSync(src, join(OUT, icon));
}

// =========================================================================
// Stage 4: Build hashed client bundle + CSS + lazy chunks with Bun.build()
// =========================================================================
const virtualTreePlugin: BunPlugin = {
  name: 'virtual-client-tree',
  setup(build) {
    build.onResolve({ filter: /^virtual:client-tree$/ }, () => ({
      path: clientTreeJsonPath,
    }));
  },
};

const clientResult = await Bun.build({
  entrypoints: [join(ROOT, 'app/client-entry.tsx')],
  outdir: ASSETS,
  target: 'browser',
  format: 'esm',
  splitting: true,
  minify: true,
  publicPath: '/assets/',
  naming: {
    entry: 'app-[hash].[ext]',
    chunk: 'chunk-[name]-[hash].[ext]',
    asset: '[name]-[hash].[ext]',
  },
  plugins: [rnWebShimPlugin, virtualTreePlugin],
  banner: `globalThis.process ??= { env: ${JSON.stringify(publicEnv)} };`,
  define,
});

if (!clientResult.success) {
  for (const log of clientResult.logs) console.error(log);
  throw new Error('Client Bun.build() failed');
}

let jsBundle = '';
let cssBundle = '';
for (const out of clientResult.outputs) {
  const rel = '/' + path.relative(OUT, out.path).split(path.sep).join('/');
  if (out.kind === 'entry-point' && rel.endsWith('.js')) jsBundle = rel;
  if (rel.startsWith('/assets/app-') && rel.endsWith('.css')) cssBundle = rel;
  if (!cssBundle && rel.endsWith('.css')) cssBundle = rel;
}

let guiCssBundle: string | undefined;
const guiBaseCss = ssr.getGuiBaseCss();
if (guiBaseCss && guiBaseCss.trim().length > 0) {
  const hash = createHash('sha256').update(guiBaseCss).digest('hex').slice(0, 8);
  const name = `gui-${hash}.css`;
  writeFileSync(join(ASSETS, name), guiBaseCss);
  guiCssBundle = `/assets/${name}`;
}

const assets: AssetPaths = { jsBundle, cssBundle, guiCssBundle };
console.log(
  `[build] 3/6 client bundle ready in ${Math.round(performance.now() - t3)}ms (${jsBundle}, ${cssBundle}${guiCssBundle ? `, ${guiCssBundle}` : ''})`,
);

// =========================================================================
// Stage 5: Parallel SSR rendering of all docs pages across worker_threads
// =========================================================================
const allSlugs = ssr.getAllDocsSlugs();
console.log(`[build] 4/6 rendering ${allSlugs.length} docs pages across ${RENDER_WORKERS} workers...`);
const t4 = performance.now();

const buckets: string[][][] = Array.from({ length: RENDER_WORKERS }, () => []);
allSlugs.forEach((slug, i) => buckets[i % RENDER_WORKERS]!.push(slug));

const summaryFiles: string[] = [];
const workerPromises = buckets.map((slugs, idx) => {
  const summaryOutPath = join(SSR_DIR, `summaries-${idx}.ndjson`);
  summaryFiles.push(summaryOutPath);
  return new Promise<{ rendered: number; failed: number }>((res, rej) => {
    const w = new Worker(new URL('./render-worker.ts', import.meta.url), {
      workerData: {
        ssrEntryPath,
        outDir: OUT,
        summaryOutPath,
        slugs,
        assets,
      },
    });
    w.on('message', (msg: { rendered: number; failed: number }) => res(msg));
    w.on('error', rej);
    w.on('exit', (code) => {
      if (code !== 0) rej(new Error(`render-worker ${idx} exited with code ${code}`));
    });
  });
});

const workerResults = await Promise.all(workerPromises);
const totalRendered = workerResults.reduce((acc, r) => acc + r.rendered, 0);
const totalFailed = workerResults.reduce((acc, r) => acc + r.failed, 0);
console.log(
  `[build] 4/6 rendered ${totalRendered} docs pages (${totalFailed} failed) in ${Math.round(performance.now() - t4)}ms`,
);
if (totalFailed > 0) {
  throw new Error(`${totalFailed} docs pages failed to render`);
}

// =========================================================================
// Stage 6: Render landing, 404, callback, blog, llms*, search, static.json, sitemap, epub
// =========================================================================
console.log('[build] 5/6 rendering site routes, blog, llms*, search index, sitemap...');
const t5 = performance.now();

function writeHtml(relPath: string, rendered: { html: string; pageData: unknown; meta: any }) {
  const full = join(OUT, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, buildHtmlDocument({ ...rendered, assets }));
}

writeHtml('index.html', ssr.renderLandingPage());

const nf = ssr.renderNotFoundPage();
writeHtml('404.html', nf);
writeHtml('404/index.html', nf);

writeHtml('callback/index.html', ssr.renderCallbackPage());

const blogRoutes = await ssr.renderBlogRoutes();
writeHtml('blog/index.html', blogRoutes.index);
writeFileSync(join(OUT, 'blog/rss.xml'), blogRoutes.rssXml);
mkdirSync(join(OUT, 'llms.mdx/blog'), { recursive: true });
writeFileSync(join(OUT, 'llms.mdx/blog/content.md'), blogRoutes.indexMarkdown);
for (const post of blogRoutes.posts) {
  writeHtml(`blog/${post.slug}/index.html`, post.rendered);
  const mdDir = join(OUT, 'llms.mdx/blog', post.slug);
  mkdirSync(mdDir, { recursive: true });
  writeFileSync(join(mdDir, 'content.md'), post.markdown);
}

const summaryByUrl = new Map<string, any>();
for (const file of summaryFiles) {
  const lines = readFileSync(file, 'utf8').split('\n');
  for (const line of lines) {
    if (!line) continue;
    const obj = JSON.parse(line);
    summaryByUrl.set(obj.url, obj);
  }
}
const orderedSummaries = allSlugs
  .map((slug) => summaryByUrl.get(slug.length === 0 ? '/docs' : `/docs/${slug.join('/')}`))
  .filter(Boolean);

writeFileSync(
  join(OUT, 'llms-full.txt'),
  orderedSummaries
    .map((s) => s.llmText)
    .filter(Boolean)
    .join('\n\n'),
);

const endpoints = await ssr.renderStaticEndpoints(orderedSummaries);
writeFileSync(join(OUT, 'llms.txt'), endpoints.llmsTxt);
mkdirSync(join(OUT, 'llms.mdx'), { recursive: true });
writeFileSync(join(OUT, 'llms.mdx/content.md'), endpoints.homeMd);
mkdirSync(join(OUT, 'llms.mdx/reference'), { recursive: true });
writeFileSync(join(OUT, 'llms.mdx/reference/content.md'), endpoints.refMd);
mkdirSync(join(OUT, 'v1'), { recursive: true });
writeFileSync(join(OUT, 'v1/search'), endpoints.searchJson);
writeFileSync(join(OUT, 'static.json'), endpoints.staticJson);
writeFileSync(join(OUT, 'sitemap.xml'), endpoints.sitemapXml);
if (endpoints.epubBuffer) {
  mkdirSync(join(OUT, 'export'), { recursive: true });
  writeFileSync(join(OUT, 'export/epub'), endpoints.epubBuffer);
}

console.log(`[build] 5/6 endpoints ready in ${Math.round(performance.now() - t5)}ms`);

rmSync(SSR_DIR, { recursive: true, force: true });

const elapsed = Math.round(performance.now() - t0);
console.log(
  `[build] 6/6 DONE: ${totalRendered} docs + ${blogRoutes.posts.length + 4} site routes built purely with Bun.build() in ${(elapsed / 1000).toFixed(1)}s -> out/`,
);
process.exit(0);
