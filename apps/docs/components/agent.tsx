'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Text } from '@hanzo/gui';
import { Check, ChevronDown, Sparkle } from '@hanzogui/lucide-icons-2';
import { DropdownMenu } from '@hanzo/ui';
import { Action } from '@/components/action';
import { useShell } from '@/components/shell';
import { AGENT_SETUP_PROMPT } from '@/lib/agent-setup-prompt';
import { twinPath } from '@/lib/twin';

const SKILLS = 'https://hanzoskills.com';
const MCP_COMMAND = 'npx -y hanzo mcp';

function prompt(url: string) {
  return `${AGENT_SETUP_PROMPT}

---

Then read ${url} — that is the page I am on — and help me use it. Skills for every
Hanzo capability are published at ${SKILLS}.`;
}

/**
 * Top-bar agent orchestration control: ask the docked Hanzo Agent, hand the
 * current page to Hanzo Chat / CLI / MCP / Claude / ChatGPT, or copy/download
 * its Markdown twin. Everything derives from the pathname.
 */
export function Agent({
  placement = 'bottom-end',
}: {
  placement?: 'bottom-end' | 'bottom' | 'bottom-start';
} = {}) {
  const pathname = usePathname();
  const { agentOpen, setAgentOpen, askAgent } = useShell();
  const [done, setDone] = useState(false);
  // Every page has a Markdown twin at `<page>.md` (scripts/twins.ts).
  const md = twinPath(pathname);
  const here = () => window.location.href;

  const copy = async (text: string | Promise<string>) => {
    await navigator.clipboard.writeText(await text);
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  };
  const go = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');
  const downloadMd = async () => {
    const text = await fetch(md).then((r) => r.text());
    const slug = (pathname.replace(/^\/+|\/+$/g, '').split('/').pop() || 'hanzo-docs') + '.md';
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = slug;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <DropdownMenu
      placement={placement}
      minWidth={256}
      trigger={
        <Action
          tone={agentOpen ? 'loud' : 'line'}
          rounded={999}
          px={12}
          render="button"
          type="button"
          data-docs-use-agent=""
          data-docs-ask-ai=""
          aria-label="Use Agent"
        >
          {done ? (
            <Check size={14} color={agentOpen ? '$background' : '$color12'} />
          ) : (
            <Sparkle size={14} color={agentOpen ? '$background' : '$color12'} />
          )}
          <Text
            fontSize="$2"
            lineHeight={18}
            fontWeight="500"
            color={agentOpen ? '$background' : '$color12'}
            $max-sm={{ display: 'none' }}
          >
            {done ? 'Copied' : 'Use Agent'}
          </Text>
          <ChevronDown size={12} color={agentOpen ? '$background' : '$color10'} />
        </Action>
      }
      items={[
        { type: 'label', label: 'Hanzo Agent' },
        {
          key: 'docs-agent',
          label: agentOpen ? 'Close Hanzo Agent (⌘I)' : 'Ask Hanzo Agent (⌘I)',
          description: 'Chat with docs in side panel',
          onSelect: () => {
            if (agentOpen) {
              setAgentOpen(false);
            } else {
              askAgent(`Summarize this page (${pathname}) and show me the quickest way to use it.`);
            }
          },
        },
        { key: 'chat', label: 'Open in Hanzo Chat', onSelect: () => go('https://hanzo.app') },
        {
          key: 'cli',
          label: 'Open in Hanzo CLI',
          description: 'Copies hanzo code command',
          onSelect: () => copy(`hanzo code ${JSON.stringify(prompt(here()))}`),
        },
        {
          key: 'mcp',
          label: 'Connect MCP',
          description: `Copies ${MCP_COMMAND}`,
          onSelect: () => copy(MCP_COMMAND),
        },
        { type: 'separator' },
        { type: 'label', label: 'Page as Markdown' },
        { key: 'copy', label: 'Copy page as Markdown', onSelect: () => copy(fetch(md).then((r) => r.text())) },
        { key: 'download', label: 'Download Markdown (.md)', onSelect: () => void downloadMd() },
        { key: 'view', label: 'View as Markdown', onSelect: () => window.location.assign(md) },
        { key: 'prompt', label: 'Copy agent prompt', onSelect: () => copy(prompt(here())) },
        { type: 'separator' },
        { type: 'label', label: 'Open in External Agent' },
        {
          key: 'claude',
          label: 'Open in Claude',
          onSelect: () => go(`https://claude.ai/new?${new URLSearchParams({ q: prompt(here()) })}`),
        },
        {
          key: 'chatgpt',
          label: 'Open in ChatGPT',
          onSelect: () => go(`https://chatgpt.com/?${new URLSearchParams({ hints: 'search', q: prompt(here()) })}`),
        },
        { type: 'separator' },
        { key: 'skills', label: 'Hanzo Skills', onSelect: () => go(SKILLS) },
      ]}
    />
  );
}
