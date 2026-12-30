import { createCore, loadConfig, indexFile, _Defaults } from '@hanzo/docs-mdx/bun';

export async function generateCollections() {
  const core = createCore({
    environment: 'bun',
    configPath: _Defaults.configPath,
    outDir: _Defaults.outDir,
    plugins: [indexFile({ target: 'default' })],
  });
  await core.init({
    config: loadConfig(core, true),
  });
  await core.emit({ write: true });
}

if (import.meta.main) {
  await generateCollections();
}
