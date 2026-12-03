import { createCore, loadConfig, indexFile, _Defaults } from '@hanzo/docs-mdx/esbuild';

export async function generateCollections() {
  const core = createCore({
    environment: 'esbuild',
    configPath: _Defaults.configPath,
    outDir: _Defaults.outDir,
    plugins: [indexFile({ target: 'default' })],
  });
  await core.init({
    config: loadConfig(core, true),
  });
  await core.emit({ write: true });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('gen-collections.ts')) {
  await generateCollections();
}
