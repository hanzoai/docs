interface SearchEntry {
  url: string;
  title: string;
  description: string;
  headings: string[];
  excerpt: string;
}

let searchIndex: SearchEntry[] | null = null;

async function loadIndex(): Promise<SearchEntry[]> {
  if (searchIndex) return searchIndex;
  try {
    const res = await fetch('/search.json');
    if (res.ok) searchIndex = (await res.json()) as SearchEntry[];
  } catch {
    searchIndex = [];
  }
  return searchIndex ?? [];
}

function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function initTheme() {
  const saved = localStorage.getItem('hd-theme');
  if (saved === 'light') document.documentElement.classList.add('light');
  const btn = document.getElementById('hd-theme-toggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const isLight = document.documentElement.classList.toggle('light');
    localStorage.setItem('hd-theme', isLight ? 'light' : 'dark');
  });
}

function initSidebar() {
  const btn = document.getElementById('hd-menu-toggle');
  const sidebar = document.getElementById('hd-sidebar');
  if (!btn || !sidebar) return;
  btn.addEventListener('click', () => sidebar.classList.toggle('open'));
}

function initCopyButtons() {
  for (const pre of document.querySelectorAll('.hd-prose pre')) {
    if (pre.querySelector('.hd-copy-btn')) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hd-copy-btn';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = 'Copied';
        setTimeout(() => {
          btn.textContent = 'Copy';
        }, 1400);
      } catch {
        btn.textContent = 'Failed';
      }
    });
    pre.appendChild(btn);
  }
}

function initTabs() {
  for (const group of document.querySelectorAll('.hd-tabs')) {
    const btns = Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > .hd-tab-bar > .hd-tab-btn'));
    const panels = Array.from(group.querySelectorAll<HTMLElement>(':scope > .hd-tab-panel'));
    btns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        btns.forEach((b, i) => b.classList.toggle('active', i === idx));
        panels.forEach((p, i) => p.classList.toggle('active', i === idx));
      });
    });
  }
}

function initSearch() {
  const openBtn = document.getElementById('hd-search-open');
  const backdrop = document.getElementById('hd-search-backdrop');
  const input = document.getElementById('hd-search-input') as HTMLInputElement | null;
  const results = document.getElementById('hd-search-results');
  if (!backdrop || !input || !results) return;

  const open = async () => {
    backdrop.classList.add('open');
    input.focus();
    render(input.value, await loadIndex());
  };
  const close = () => backdrop.classList.remove('open');

  const render = (q: string, entries: SearchEntry[]) => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = terms.length === 0
      ? entries.slice(0, 12)
      : entries
          .map((e) => {
            const hayTitle = e.title.toLowerCase();
            const hayAll = `${hayTitle} ${e.description} ${e.headings.join(' ')} ${e.excerpt}`.toLowerCase();
            let score = 0;
            for (const t of terms) {
              if (!hayAll.includes(t)) return { e, score: 0 };
              score += hayTitle.includes(t) ? 5 : 1;
            }
            return { e, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 16)
          .map((x) => x.e);

    if (matches.length === 0) {
      results.innerHTML = '<div class="hd-search-item"><div class="hd-search-item-desc">No matching pages.</div></div>';
      return;
    }
    results.innerHTML = matches
      .map(
        (m) =>
          `<a class="hd-search-item" href="${esc(m.url)}"><div class="hd-search-item-title">${esc(m.title)}</div><div class="hd-search-item-desc">${esc(m.description || m.excerpt)}</div></a>`,
      )
      .join('');
  };

  openBtn?.addEventListener('click', open);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  input.addEventListener('input', async () => render(input.value, await loadIndex()));
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (backdrop.classList.contains('open')) close();
      else void open();
    } else if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      close();
    }
  });
}

initTheme();
initSidebar();
initCopyButtons();
initTabs();
initSearch();
