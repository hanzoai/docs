import type { Root } from 'mdast';
import type { Transformer } from 'unified';
import { visit } from 'unist-util-visit';
import { type CodeBlockTabsOptions, generateCodeBlockTabs } from '@/mdx-plugins/codeblock-utils';

interface PackageManager {
  name: string;
  value?: string;
  command: (command: string) => string | undefined;
}

export interface RemarkNpmOptions {
  persist?:
    | {
        id: string;
      }
    | false;

  packageManagers?: PackageManager[];
}

function toBunCommand(cmd: string): string {
  return cmd
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (/^npx\s+/.test(trimmed)) return trimmed.replace(/^npx\s+/, 'bunx ');
      if (/^(?:npm|pnpm|yarn)\s+(?:install|i|add)\s+/.test(trimmed)) {
        return trimmed.replace(/^(?:npm|pnpm|yarn)\s+(?:install|i|add)\s+/, 'bun add ');
      }
      if (/^(?:npm|pnpm|yarn)\s+(?:install|i)$/.test(trimmed)) return 'bun install';
      if (/^(?:npm|pnpm|yarn)\s+run\s+/.test(trimmed)) {
        return trimmed.replace(/^(?:npm|pnpm|yarn)\s+run\s+/, 'bun run ');
      }
      if (/^(?:npm|pnpm|yarn)\s+create\s+/.test(trimmed)) {
        return trimmed.replace(/^(?:npm|pnpm|yarn)\s+create\s+/, 'bun create ');
      }
      return line;
    })
    .join('\n');
}

export function remarkNpm({
  persist = false,
  packageManagers = [{ command: toBunCommand, name: 'bun' }],
}: RemarkNpmOptions = {}): Transformer<Root, Root> {
  return (tree) => {
    visit(tree, 'code', (node, idx, parent) => {
      if (typeof idx !== 'number' || !parent) return;
      let code: string;

      switch (node.lang) {
        case 'package-install':
          code = node.value;
          if (!/^(bun|bunx|npm|npx)\b/.test(code)) {
            code = `bun add ${code}`;
          }
          break;
        case 'npm':
          code = node.value;
          break;
        default:
          return;
      }

      const options: CodeBlockTabsOptions = {
        persist,
        tabs: [],
        triggers: [],
      };

      for (const manager of packageManagers) {
        const value = manager.value ?? manager.name;
        const command = manager.command(code);
        if (!command || command.length === 0) continue;

        options.defaultValue ??= value;
        options.triggers.push({
          value,
          children: [{ type: 'text', value: manager.name }],
        });
        options.tabs.push({
          value,
          children: [
            {
              type: 'code',
              lang: 'bash',
              meta: node.meta,
              value: command,
            },
          ],
        });
      }

      parent.children[idx] = generateCodeBlockTabs(options);
      return 'skip';
    });
  };
}
