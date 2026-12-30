#!/usr/bin/env bun
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out');
process.chdir(ROOT);

const port = Number(process.env.PORT ?? 3000);

async function runBuild(): Promise<void> {
  await new Promise<void>((res, rej) => {
    const child = spawn(process.execPath, ['./scripts/build.ts'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    child.on('exit', (code) => (code === 0 ? res() : rej(new Error(`build exited ${code}`))));
  });
}

if (!fs.existsSync(path.join(OUT, 'index.html'))) {
  console.log('[dev] initial Bun.build()...');
  await runBuild();
}

const server = Bun.serve({
  port,
  hostname: '0.0.0.0',
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/health') {
      return Response.json({ status: 'ok', service: 'docs' });
    }
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const candidates = rel
      ? [path.resolve(OUT, rel), path.resolve(OUT, rel, 'index.html')]
      : [path.resolve(OUT, 'index.html')];

    for (const candidate of candidates) {
      if (
        (candidate === OUT || candidate.startsWith(OUT + path.sep)) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return new Response(Bun.file(candidate), { headers: { 'cache-control': 'no-cache' } });
      }
    }
    const nf = path.join(OUT, '404.html');
    return fs.existsSync(nf)
      ? new Response(Bun.file(nf), { status: 404 })
      : new Response('Not Found', { status: 404 });
  },
});

console.log(`[dev] docs listening on http://0.0.0.0:${server.port}`);

let building = false;
let queued = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRebuild(changed: string) {
  console.log(`[dev] change detected: ${changed}`);
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(async () => {
    if (building) {
      queued = true;
      return;
    }
    building = true;
    try {
      await runBuild();
    } catch (err) {
      console.error('[dev] rebuild failed:', err);
    } finally {
      building = false;
      if (queued) {
        queued = false;
        scheduleRebuild('queued');
      }
    }
  }, 250);
}

for (const dir of ['app', 'components', 'lib', 'content']) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) continue;
  fs.watch(full, { recursive: true }, (_event, filename) => {
    if (filename) scheduleRebuild(`${dir}/${filename}`);
  });
}
