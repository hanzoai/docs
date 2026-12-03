import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHtmlDocument, type AssetPaths } from './html-doc.ts';

const { ssrEntryPath, outDir, summaryOutPath, slugs, assets } = workerData as {
  ssrEntryPath: string;
  outDir: string;
  summaryOutPath: string;
  slugs: string[][];
  assets: AssetPaths;
};

const ssr = (await import(pathToFileURL(ssrEntryPath).href)) as typeof import('../app/ssr-entry.tsx');
await ssr.initSyncHighlighter();

const summaryStream = fs.createWriteStream(summaryOutPath, 'utf8');
let rendered = 0;
let failed = 0;

for (const slug of slugs) {
  try {
    const result = await ssr.renderSingleDocPage(slug);
    if (!result) continue;

    // 1. Write HTML page: out/docs/<slug>/index.html
    const htmlDir = slug.length === 0 ? path.join(outDir, 'docs') : path.join(outDir, 'docs', ...slug);
    fs.mkdirSync(htmlDir, { recursive: true });
    const doc = buildHtmlDocument({
      html: result.rendered.html,
      pageData: result.rendered.pageData,
      meta: result.rendered.meta,
      assets,
    });
    fs.writeFileSync(path.join(htmlDir, 'index.html'), doc);

    // 2. Write Markdown twin: out/llms.mdx/docs/<slug>/content.md
    const mdPath = path.join(outDir, 'llms.mdx', 'docs', ...result.summary.markdownSegments);
    fs.mkdirSync(path.dirname(mdPath), { recursive: true });
    fs.writeFileSync(mdPath, result.summary.llmText);

    // 3. Stream lightweight summary line for llms-full.txt, static.json, v1/search, sitemap.xml
    summaryStream.write(JSON.stringify(result.summary) + '\n');
    rendered++;
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[render-worker] FAILED /docs/${slug.join('/')}: ${msg}`);
  }
}

await new Promise<void>((resolve, reject) => {
  summaryStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
});

parentPort!.postMessage({ rendered, failed });
