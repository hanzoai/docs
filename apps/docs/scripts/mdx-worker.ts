import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs/promises';
import {
  createCore,
  loadConfig,
  createIntegratedConfigLoader,
  createMdxLoader,
  createMetaLoader,
} from '@hanzo/docs-mdx/esbuild';

const { root, configPath, outDir } = workerData as {
  root: string;
  configPath: string;
  outDir: string;
};


const core = createCore({
  environment: 'esbuild',
  configPath,
  outDir,
});

await core.init({
  // buildConfig = false because main thread already compiled .docs/source.config.mjs
  config: loadConfig(core, false),
});

const configLoader = createIntegratedConfigLoader(core);
const mdxLoader = createMdxLoader(configLoader);
const metaLoader = createMetaLoader(configLoader, { json: 'json', yaml: 'js' });

function parseQuery(qs: string): Record<string, string> {
  const out: Record<string, string> = {};
  const sp = new URLSearchParams(qs.startsWith('?') ? qs.slice(1) : qs);
  for (const [k, v] of sp.entries()) out[k] = v;
  return out;
}

parentPort!.on(
  'message',
  async (msg: { id: number; kind: 'mdx' | 'meta'; filePath: string; query: string }) => {
    try {
      const source = await fs.readFile(msg.filePath, 'utf8');
      const query = parseQuery(msg.query);
      const loader = msg.kind === 'meta' ? metaLoader : mdxLoader;
      const res = await loader.load({
        filePath: msg.filePath,
        query,
        development: false,
        compiler: { addDependency: () => {} },
        getSource: async () => source,
      });
      parentPort!.postMessage({
        id: msg.id,
        code: res?.code ?? '',
        moduleType: res?.moduleType ?? 'js',
      });
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      parentPort!.postMessage({
        id: msg.id,
        error: `${e.message}\n${e.stack ?? ''}`,
      });
    }
  },
);

parentPort!.postMessage({ ready: true });
