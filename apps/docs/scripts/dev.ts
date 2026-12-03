#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);

const port = process.env.PORT ?? '3000';

async function runBuild(): Promise<void> {
  await new Promise<void>((res, rej) => {
    const child = spawn(process.execPath, ['./scripts/build.ts'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    child.on('exit', (code) => (code === 0 ? res() : rej(new Error(`build exited ${code}`))));
  });
}

if (!fs.existsSync(path.join(ROOT, 'out/index.html'))) {
  console.log('[dev] initial esbuild build...');
  await runBuild();
}

console.log(`[dev] starting native hanzo serve out -p ${port}`);
const server = spawn('hanzo', ['serve', 'out', '-p', port], {
  cwd: ROOT,
  stdio: 'inherit',
});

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

process.on('SIGINT', () => {
  server.kill('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  server.kill('SIGTERM');
  process.exit(0);
});
