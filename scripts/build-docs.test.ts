import { describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSite, bundleSharedAssets, parseFrontmatter, renderMdxToHtml } from './build-docs.ts';

describe('shared pure-Bun docs builder', () => {
  it('parses YAML frontmatter cleanly', () => {
    const { data, body } = parseFrontmatter(`---\ntitle: "Hanzo Base"\ndescription: 'Realtime BaaS'\n---\n\n# Hello\n`);
    expect(data.title).toBe('Hanzo Base');
    expect(data.description).toBe('Realtime BaaS');
    expect(body.trim()).toBe('# Hello');
  });

  it('renders MDX components and GFM markdown via Bun.markdown.html()', () => {
    const md = [
      'import { Callout } from "docs";',
      '',
      '## Getting Started',
      '',
      '<Callout title="Note">Use `bun install`.</Callout>',
      '',
      '<Cards>',
      '  <Card title="CLI" href="/docs/cli" description="Command line tools" />',
      '</Cards>',
      '',
      '| Tool | Status |',
      '| --- | --- |',
      '| Bun | Active |',
    ].join('\n');

    const { html, headings } = renderMdxToHtml(md);
    expect(headings).toEqual([{ id: 'getting-started', text: 'Getting Started', depth: 2 }]);
    expect(html).toContain('hd-callout');
    expect(html).toContain('hd-cards');
    expect(html).toContain('<table>');
    expect(html).not.toContain('import { Callout }');
  });

  it('builds a full static site with HTML, search.json, llms.txt, sitemap, and markdown twins', async () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'hanzo-docs-builder-'));
    try {
      mkdirSync(path.join(tmp, 'content/docs'), { recursive: true });
      writeFileSync(
        path.join(tmp, 'site.json'),
        JSON.stringify({
          name: 'Test Docs',
          title: 'Test Docs Site',
          description: 'Verification fixture',
          url: 'https://test.hanzo.ai',
        }),
      );
      writeFileSync(
        path.join(tmp, 'content/docs/meta.json'),
        JSON.stringify({ pages: ['index', 'guide'] }),
      );
      writeFileSync(
        path.join(tmp, 'content/docs/index.mdx'),
        `---\ntitle: Overview\ndescription: Start here\n---\n\n## Welcome\n\nHello world.\n`,
      );
      writeFileSync(
        path.join(tmp, 'content/docs/guide.mdx'),
        `---\ntitle: Guide\ndescription: Step by step\n---\n\n## Step One\n\nRun \`bun run build\`.\n`,
      );

      const assets = await bundleSharedAssets();
      const res = await buildSite(tmp, assets);
      expect(res.pages).toBe(4);
      expect(existsSync(path.join(tmp, 'out/index.html'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/docs/index.html'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/docs/guide/index.html'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/docs/guide.md'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/404.html'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/llms.txt'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/llms-full.txt'))).toBe(true);
      expect(existsSync(path.join(tmp, 'out/sitemap.xml'))).toBe(true);

      const search = JSON.parse(readFileSync(path.join(tmp, 'out/search.json'), 'utf8')) as Array<{
        url: string;
        title: string;
      }>;
      expect(search.map((s) => s.url).sort()).toEqual(['/docs', '/docs/guide']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
