#!/usr/bin/env bun
/**
 * Shared pure-Bun static server for Hanzo docs sites (Bun.serve()).
 *
 * Usage:
 *   bun scripts/serve-docs.ts apps/docs
 *   bun scripts/serve-docs.ts apps/zen-docs --watch
 */
import { existsSync, statSync, watch } from 'node:fs';
import path from 'node:path';
import { buildSite } from './build-docs.ts';

const arg = process.argv[2] ?? 'apps/docs';
const watchMode = process.argv.includes('--watch');
const appDir = path.resolve(arg);
const distDir = path.join(appDir, 'out');
const appName = path.basename(appDir);
const PORT = Number(process.env.PORT ?? 3000);

if (!existsSync(path.join(distDir, 'index.html')) && appName !== 'docs') {
  await buildSite(appDir);
}

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/health') {
      return Response.json({ status: 'ok', service: appName });
    }

    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const candidates = rel
      ? [
          path.resolve(distDir, rel),
          path.resolve(distDir, rel, 'index.html'),
          path.resolve(distDir, `${rel}.html`),
        ]
      : [path.resolve(distDir, 'index.html')];

    for (const candidate of candidates) {
      if (
        (candidate === distDir || candidate.startsWith(distDir + path.sep)) &&
        existsSync(candidate) &&
        statSync(candidate).isFile()
      ) {
        const cache = rel.startsWith('assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache';
        return new Response(Bun.file(candidate), {
          headers: { 'cache-control': cache },
        });
      }
    }

    const notFound = path.join(distDir, '404.html');
    if (existsSync(notFound)) {
      return new Response(Bun.file(notFound), {
        status: 404,
        headers: { 'cache-control': 'no-cache' },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
});

console.log(`[serve-docs] ${appName} listening on http://0.0.0.0:${server.port}`);

if (watchMode && appName !== 'docs') {
  const contentDir = path.join(appDir, 'content');
  if (existsSync(contentDir)) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    watch(contentDir, { recursive: true }, (_event, file) => {
      if (!file) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const res = await buildSite(appDir);
          console.log(`[serve-docs] rebuilt ${res.app} (${res.pages} pages) in ${res.elapsedMs}ms`);
        } catch (err) {
          console.error('[serve-docs] rebuild failed:', err);
        }
      }, 150);
    });
  }
}
