import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

const COMPETING_PKG_NAMES = [
  '@playwright/test',
  'playwright',
  'playwright-core',
  'puppeteer',
  'puppeteer-core',
  'selenium-webdriver',
  'webdriverio',
  'cypress',
  'browser-use',
  '@browserbasehq/stagehand',
];

function walkFiles(dir: string, predicate: (filePath: string) => boolean, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'out') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

describe('no competing browser automation dependencies', () => {
  it('has zero playwright.config.* files in the repository', () => {
    const configs = walkFiles(REPO_ROOT, (f) => /^playwright(\..+)?\.config\./.test(path.basename(f)));
    expect(configs).toEqual([]);
  });

  it('declares zero competing browser packages across all package.json manifests and pnpm-workspace.yaml', () => {
    const offenders: string[] = [];
    const manifests = walkFiles(REPO_ROOT, (f) => path.basename(f) === 'package.json');
    for (const file of manifests) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
        const deps = pkg[section] as Record<string, unknown> | undefined;
        if (!deps) continue;
        for (const bad of COMPETING_PKG_NAMES) {
          if (bad in deps) {
            offenders.push(`${path.relative(REPO_ROOT, file)} (${section}: ${bad})`);
          }
        }
      }
    }
    const workspace = fs.readFileSync(path.join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8');
    for (const bad of COMPETING_PKG_NAMES) {
      if (workspace.includes(`'${bad}':`) || workspace.includes(`"${bad}":`)) {
        offenders.push(`pnpm-workspace.yaml (${bad})`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('uses @hanzo/browser instead of @playwright/test in apps/docs/e2e and apps/platform/e2e', () => {
    const e2eFiles = [
      ...walkFiles(path.join(REPO_ROOT, 'apps/docs/e2e'), (f) => f.endsWith('.ts')),
      ...walkFiles(path.join(REPO_ROOT, 'apps/platform/e2e'), (f) => f.endsWith('.ts')),
    ];
    expect(e2eFiles.length).toBeGreaterThan(0);
    for (const file of e2eFiles) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src, path.relative(REPO_ROOT, file)).not.toMatch(/from\s+['"]@playwright\/test['"]/);
    }
  });

  it('keeps competing browser tools out of authored docs, pricing pages, skills, and project registries', () => {
    const checked = [
      'apps/docs/content/docs/mcp.mdx',
      'apps/docs/content/docs/dev/usage/js-repl.mdx',
      'apps/dev-docs/content/docs/usage/js-repl.mdx',
      'apps/bot-docs/content/docs/tools/browser.mdx',
      'apps/bot-docs/content/docs/tools/diffs.mdx',
      'apps/bot-docs/content/docs/tools/index.mdx',
      'apps/bot-docs/app/(home)/pricing/page.tsx',
      'apps/engine-docs/app/(home)/pricing/page.tsx',
      'apps/ml-docs/app/(home)/pricing/page.tsx',
      'apps/router-docs/app/(home)/pricing/page.tsx',
      'apps/bot-docs/data/skills.json',
      'apps/engine-docs/data/skills.json',
      'apps/ml-docs/data/skills.json',
      'apps/router-docs/data/skills.json',
      'apps/docs/projects.config.json',
      'apps/docs/projects.json',
      'apps/docs/content/docs/projects/meta.json',
      'apps/docs/content/docs/projects/hanzoai/index.mdx',
    ];
    const forbidden = /\b(playwright|puppeteer|selenium|webdriverio|browser-use|stagehand)\b/i;
    const offenders: string[] = [];
    for (const rel of checked) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      const match = content.match(forbidden);
      if (match) offenders.push(`${rel}: ${match[0]}`);
    }
    expect(offenders).toEqual([]);
  });
});
