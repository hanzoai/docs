import { isValidElement, type ReactNode } from 'react';
import type * as PageTree from '@hanzo/docs-core/page-tree';
import type { TOCItemType } from '@hanzo/docs-core/toc';
import { inlineCode } from '@/lib/inline-code';

/** Extract plain text from any ReactNode so metadata/TOC/tree serialize cleanly. */
export function reactNodeToText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(reactNodeToText).join('');
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return reactNodeToText(props.children);
  }
  return '';
}

function serializeNode(node: PageTree.Node): PageTree.Node {
  if (node.type === 'separator') {
    return {
      ...node,
      name: typeof node.name === 'string' ? node.name : reactNodeToText(node.name),
      icon: undefined,
    };
  }
  if (node.type === 'page') {
    return {
      ...node,
      name: typeof node.name === 'string' ? node.name : reactNodeToText(node.name),
      description:
        node.description === undefined
          ? undefined
          : typeof node.description === 'string'
            ? node.description
            : reactNodeToText(node.description),
      icon: undefined,
    };
  }
  return {
    ...node,
    name: typeof node.name === 'string' ? node.name : reactNodeToText(node.name),
    description:
      node.description === undefined
        ? undefined
        : typeof node.description === 'string'
          ? node.description
          : reactNodeToText(node.description),
    icon: undefined,
    index: node.index ? (serializeNode(node.index) as PageTree.Item) : undefined,
    children: node.children.map(serializeNode),
  };
}

export function serializeTree(tree: PageTree.Root): PageTree.Root {
  return {
    ...tree,
    name: typeof tree.name === 'string' ? tree.name : reactNodeToText(tree.name),
    children: tree.children.map(serializeNode),
  };
}

function reviveNode(node: PageTree.Node): PageTree.Node {
  if (node.type === 'separator') return node;
  if (node.type === 'page') {
    const rawName = typeof node.name === 'string' ? node.name : '';
    const isCode = rawName.endsWith('()') || /^<\w+ \/>$/.test(rawName);
    return {
      ...node,
      name: isCode ? (
        <code key="0" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8125rem' }}>
          {rawName}
        </code>
      ) : (
        node.name
      ),
      description:
        typeof node.description === 'string' && node.description.includes('`')
          ? inlineCode(node.description)
          : node.description,
    };
  }
  return {
    ...node,
    index: node.index ? (reviveNode(node.index) as PageTree.Item) : undefined,
    children: node.children.map(reviveNode),
  };
}

export function reviveTree(tree: PageTree.Root): PageTree.Root {
  return {
    ...tree,
    children: tree.children.map(reviveNode),
  };
}

export interface SerializedTOCItem {
  title: string;
  url: string;
  depth: number;
}

export function serializeToc(toc: TOCItemType[]): SerializedTOCItem[] {
  return toc.map((item) => ({
    title: reactNodeToText(item.title),
    url: item.url,
    depth: item.depth,
  }));
}

export interface SerializedCrumb {
  name: string;
  url?: string;
}

export interface SerializedTurn {
  name: string;
  url: string;
}

export type PageHydrationData =
  | {
      kind: 'docs';
      pathname: string;
      title: string;
      description?: string;
      crumbs: SerializedCrumb[];
      toc: SerializedTOCItem[];
      previous?: SerializedTurn;
      next?: SerializedTurn;
      updated?: string;
    }
  | {
      kind: 'blog-post';
      pathname: string;
      title: string;
      description?: string;
      crumbs: SerializedCrumb[];
      toc: SerializedTOCItem[];
    }
  | {
      kind: 'shell';
      pathname: string;
    }
  | {
      kind: 'callback';
      pathname: string;
    };
