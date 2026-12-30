import { pathToFileURL } from 'node:url';
import type { LoadedConfig } from './build';
import { buildConfig } from './build';
import type { Core } from '../core';

async function compileConfig(core: Core) {
  const { configPath, outDir } = core.getOptions();

  const result = await Bun.build({
    entrypoints: [configPath],
    outdir: outDir,
    naming: 'source.config.mjs',
    target: 'bun',
    format: 'esm',
    packages: 'external',
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error('failed to compile configuration file');
  }
}

/**
 * Load config
 *
 * @param build - By default, it assumes the config file has been compiled. Set this `true` to compile the config first.
 */
export async function loadConfig(core: Core, build = false): Promise<LoadedConfig> {
  if (build) await compileConfig(core);

  const url = pathToFileURL(core.getCompiledConfigPath());
  // always return a new config
  url.searchParams.set('hash', Date.now().toString());

  const loaded = await import(url.href);
  return buildConfig(loaded as Record<string, unknown>, process.cwd());
}
