import { Fragment, type ReactNode } from 'react';
import { jsx, jsxs } from 'react/jsx-runtime';
import { toJsxRuntime, type Components } from 'hast-util-to-jsx-runtime';
import { createHighlighter, createJavaScriptRegexEngine, type Highlighter } from 'shiki';
import { shikiConfig } from '@/lib/shiki';

const COMMON_LANGS = [
  'bash',
  'sh',
  'shell',
  'zsh',
  'json',
  'jsonc',
  'yaml',
  'toml',
  'typescript',
  'ts',
  'tsx',
  'javascript',
  'js',
  'jsx',
  'python',
  'py',
  'go',
  'rust',
  'rs',
  'http',
  'sql',
  'graphql',
  'html',
  'css',
  'markdown',
  'md',
  'mdx',
  'dockerfile',
  'diff',
  'c',
  'cpp',
  'java',
  'kotlin',
  'swift',
  'ruby',
  'php',
  'csharp',
  'solidity',
  'xml',
] as const;

let highlighterPromise: Promise<Highlighter> | null = null;
let highlighterSync: Highlighter | null = null;

export async function initSyncHighlighter(): Promise<Highlighter> {
  if (highlighterSync) return highlighterSync;
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: [shikiConfig.themes.light, shikiConfig.themes.dark],
      langs: [...COMMON_LANGS],
      engine: createJavaScriptRegexEngine(),
    }).then((h) => {
      highlighterSync = h;
      return h;
    });
  }
  return highlighterPromise;
}

export function highlightSync(
  code: string,
  lang: string,
  components?: Partial<Components>,
): ReactNode {
  const normalized = (lang || 'text').toLowerCase();
  if (highlighterSync) {
    const loaded = highlighterSync.getLoadedLanguages();
    const targetLang =
      normalized === 'text' || normalized === 'plaintext' || normalized === 'txt'
        ? 'text'
        : loaded.includes(normalized)
          ? normalized
          : 'text';
    const hast = highlighterSync.codeToHast(code, {
      lang: targetLang,
      themes: shikiConfig.themes,
      defaultColor: shikiConfig.defaultColor,
    });
    return toJsxRuntime(hast as never, {
      Fragment,
      jsx: jsx as never,
      jsxs: jsxs as never,
      components,
    });
  }

  const Pre = components?.pre ?? 'pre';
  return jsx(Pre as never, {
    children: jsx('code', { children: code }),
  });
}
