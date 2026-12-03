'use client';

import { createElement } from 'react';

function makeIsland(name: string) {
  return function CatalogIsland() {
    return createElement('div', { 'data-docs-island': name });
  };
}

export const ModelsCatalog = makeIsland('ModelsCatalog');
export const ConnectorsCatalog = makeIsland('ConnectorsCatalog');
export const InstallCatalog = makeIsland('InstallCatalog');
