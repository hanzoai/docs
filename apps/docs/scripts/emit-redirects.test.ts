import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { parse } from './emit-redirects';

const FILE = path.join(import.meta.dirname, '..', 'public/_redirects');

describe('sign-in aliases in public/_redirects', () => {
  it('sends /login, /sign-in, /signin and trailing slashes to https://hanzo.ai/login', () => {
    const src = fs.readFileSync(FILE, 'utf8');
    const { exact } = parse(src);
    const aliases = ['/login', '/login/', '/sign-in', '/sign-in/', '/signin', '/signin/'];
    for (const from of aliases) {
      const hits = exact.filter((r) => r.from === from);
      expect(hits, from).toEqual([{ from, to: 'https://hanzo.ai/login' }]);
    }
  });
});
