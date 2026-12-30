import type { BunPlugin } from 'bun';
import { createMdxLoader } from '../loaders/mdx';
import { buildConfig } from '../config/build';
import { pathToFileURL } from 'node:url';
import { _Defaults, type CoreOptions, createCore } from '../core';
import { createIntegratedConfigLoader } from '../loaders/config';
import { createMetaLoader } from '../loaders/meta';
import { toBun } from '../loaders/adapter';

export { createCore, _Defaults } from '../core';
export { loadConfig } from '../config/load-from-file';
export { buildConfig } from '../config/build';
export { createMdxLoader } from '../loaders/mdx';
export { createMetaLoader } from '../loaders/meta';
export { createIntegratedConfigLoader, createStandaloneConfigLoader } from '../loaders/config';
export { buildMDX } from '../loaders/mdx/build-mdx';
export { parseFrontmatter } from '../utils/frontmatter';
export { default as indexFile } from '../plugins/index-file';

export interface MdxPluginOptions extends Partial<CoreOptions> {
  /**
   * Skip meta file transformation step
   */
  disableMetaFile?: boolean;
}

export function createMdxPlugin(options: MdxPluginOptions = {}): BunPlugin {
  const {
    environment = 'bun',
    outDir = _Defaults.outDir,
    configPath = _Defaults.configPath,
    disableMetaFile = false,
  } = options;

  return {
    name: 'bun-plugin-hanzo-docs-mdx',
    async setup(build) {
      const importPath = pathToFileURL(configPath).href;
      const core = createCore({
        environment,
        outDir,
        configPath,
      });

      await core.init({
        config: buildConfig(await import(importPath), process.cwd()),
      });

      const configLoader = createIntegratedConfigLoader(core);
      toBun(createMdxLoader(configLoader))(build);
      if (!disableMetaFile) toBun(createMetaLoader(configLoader))(build);
    },
  };
}
