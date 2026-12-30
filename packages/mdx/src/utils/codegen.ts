import path from 'node:path';
import { glob } from 'tinyglobby';

export interface GlobImportOptions {
  base: string;
  query?: Record<string, string | undefined>;
  import?: string;
  eager?: boolean;
}

export interface CodeGenOptions {
  target: 'default';
  outDir: string;
  jsExtension: boolean;
  globCache: Map<string, Promise<string[]>>;
}

export type CodeGen = ReturnType<typeof createCodegen>;

export function createCodegen({
  target = 'default',
  outDir = '',
  jsExtension = false,
  globCache = new Map(),
}: Partial<CodeGenOptions>) {
  let eagerImportId = 0;
  const banner: string[] = ['// @ts-nocheck'];

  return {
    options: {
      target,
      outDir,
    } as CodeGenOptions,
    lines: [] as string[],
    addImport(statement: string) {
      this.lines.unshift(statement);
    },
    async pushAsync(insert: Promise<string | undefined>[]) {
      for (const line of await Promise.all(insert)) {
        if (line === undefined) continue;
        this.lines.push(line);
      }
    },

    async generateGlobImport(
      patterns: string | string[],
      options: GlobImportOptions,
    ): Promise<string> {
      return this.generateNodeGlobImport(patterns, options);
    },

    async generateNodeGlobImport(
      patterns: string | string[],
      { base, eager = false, query = {}, import: importName }: GlobImportOptions,
    ): Promise<string> {
      const cacheKey = JSON.stringify({ patterns, base });
      let files = globCache.get(cacheKey);
      if (!files) {
        files = glob(patterns, {
          cwd: base,
        });
        globCache.set(cacheKey, files);
      }

      let code: string = '{';
      for (const item of await files) {
        const fullPath = path.join(base, item);
        const searchParams = new URLSearchParams();

        for (const [k, v] of Object.entries(query)) {
          if (v !== undefined) searchParams.set(k, v);
        }

        const importPath = this.formatImportPath(fullPath) + '?' + searchParams.toString();
        if (eager) {
          const name = `__fd_glob_${eagerImportId++}`;
          this.lines.unshift(
            importName
              ? `import { ${importName} as ${name} } from ${JSON.stringify(importPath)}`
              : `import * as ${name} from ${JSON.stringify(importPath)}`,
          );

          code += `${JSON.stringify(item)}: ${name}, `;
        } else {
          let line = `${JSON.stringify(item)}: () => import(${JSON.stringify(importPath)})`;
          if (importName) {
            line += `.then(mod => mod.${importName})`;
          }

          code += `${line}, `;
        }
      }

      code += '}';
      return code;
    },
    formatImportPath(file: string) {
      const ext = path.extname(file);
      let filename: string;

      if (ext === '.ts') {
        filename = file.substring(0, file.length - ext.length);
        if (jsExtension) filename += '.js';
      } else {
        filename = file;
      }

      const importPath = slash(path.relative(outDir, filename));
      return importPath.startsWith('.') ? importPath : `./${importPath}`;
    },
    toString() {
      return [...banner, ...this.lines].join('\n');
    },
  };
}

export function slash(filePath: string): string {
  if (filePath.startsWith('\\\\?\\')) {
    return filePath;
  }
  return filePath.replaceAll('\\', '/');
}

export function ident(code: string, tab: number = 1) {
  return code
    .split('\n')
    .map((v) => '  '.repeat(tab) + v)
    .join('\n');
}
