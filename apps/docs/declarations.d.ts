declare module '*.css';
declare module 'virtual:client-tree' {
  import type * as PageTree from '@hanzo/docs-core/page-tree';
  const tree: PageTree.Root;
  export default tree;
}
