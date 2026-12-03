const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('theme');var r=document.documentElement;if(t==='light'){r.classList.remove('t_dark');r.classList.add('t_light');}else{r.classList.remove('t_light');r.classList.add('t_dark');}}catch(e){}})();`;

const escAttr = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const safeJson = (v: unknown) =>
  JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export interface AssetPaths {
  jsBundle: string;
  cssBundle: string;
  guiCssBundle?: string;
}

export interface PageMetaInput {
  title: string;
  description: string;
  canonical: string;
  markdownTwin?: string;
  noindex?: boolean;
  ogType?: 'website' | 'article';
}

function extractInlineStyles(html: string): { styles: string; body: string } {
  const styles: string[] = [];
  const body = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, (match) => {
    styles.push(match);
    return '';
  });
  return { styles: styles.join('\n'), body };
}

export function buildHtmlDocument({
  html,
  pageData,
  meta,
  assets,
}: {
  html: string;
  pageData: unknown;
  meta: PageMetaInput;
  assets: AssetPaths;
}): string {
  const { styles, body } = extractInlineStyles(html);
  const robotsTag = meta.noindex
    ? '<meta name="robots" content="noindex, follow" />'
    : '';
  const mdAlt = meta.markdownTwin
    ? `<link rel="alternate" type="text/markdown" href="${escAttr(meta.markdownTwin)}" />`
    : '';

  return `<!DOCTYPE html>
<html lang="en" class="t_dark" data-brand="hanzo">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="dark light" />
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000" />
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />
  <script>${THEME_INIT_SCRIPT}</script>
  <title>${escAttr(meta.title)}</title>
  <meta name="description" content="${escAttr(meta.description)}" />
  ${robotsTag}
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="apple-touch-icon" href="/apple-icon.png" />
  <link rel="canonical" href="${escAttr(meta.canonical)}" />
  <link rel="alternate" type="text/plain" href="/llms.txt" title="llms.txt" />
  <link rel="alternate" type="application/rss+xml" title="Hanzo Docs Blog" href="https://docs.hanzo.ai/blog/rss.xml" />
  ${mdAlt}
  <link rel="help" href="/docs/agents" title="For agents: get an API key in one call" />
  <meta property="og:title" content="${escAttr(meta.title)}" />
  <meta property="og:description" content="${escAttr(meta.description)}" />
  <meta property="og:site_name" content="Hanzo Docs" />
  <meta property="og:type" content="${escAttr(meta.ogType ?? 'website')}" />
  <meta property="og:url" content="${escAttr(meta.canonical)}" />
  <meta property="og:image" content="https://docs.hanzo.ai/banner.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:creator" content="@hanzoai" />
  <meta name="twitter:title" content="${escAttr(meta.title)}" />
  <meta name="twitter:description" content="${escAttr(meta.description)}" />
  <meta name="twitter:image" content="https://docs.hanzo.ai/banner.png" />
  ${assets.cssBundle ? `<link rel="stylesheet" href="${assets.cssBundle}" />` : ''}
  ${assets.guiCssBundle ? `<link rel="stylesheet" href="${assets.guiCssBundle}" />` : ''}
  ${styles}
</head>
<body>
  <div id="docs-root">${body}</div>
  <script type="application/json" id="__DOCS_PAGE_DATA__">${safeJson(pageData)}</script>
  <script type="module" src="${assets.jsBundle}"></script>
</body>
</html>
`;
}
