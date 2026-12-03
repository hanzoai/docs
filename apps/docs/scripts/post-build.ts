import fs from 'node:fs';
import path from 'node:path';
import { updateSearchIndexes } from './update-hanzo-index';
import { emit as emitRedirects } from './emit-redirects';
import { check as checkLinks } from './check-links';
import { run as placeTwins } from './twins';

function loadDotEnv(dir: string) {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  }
}

loadDotEnv(process.cwd());

async function main() {
  emitRedirects();
  placeTwins();
  checkLinks();
  await updateSearchIndexes();
}

await main().catch((e) => {
  console.error('Failed to run post build script', e);
});
