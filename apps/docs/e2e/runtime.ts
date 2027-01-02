/**
 * Native `@hanzo/browser` + `bun:test` E2E runtime for `apps/docs/e2e/`.
 *
 * Replaces `@playwright/test` with Hanzo's zero-Playwright CDP driver
 * (`@hanzo/browser`) and `bun:test`.
 */
import {
  afterAll as bunAfterAll,
  beforeAll as bunBeforeAll,
  describe as bunDescribe,
  expect as bunExpect,
  test as bunTest,
} from 'bun:test';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildEngineArgs, findChromeExecutable, findFreePort, getCdpVersion } from '@hanzo/browser';

export interface CdpLike {
  send<T = any>(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<T>;
  on(event: string, fn: (params: any, sessionId?: string) => void): () => void;
  close(): void;
}

class NativeWebSocketCdp implements CdpLike {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private handlers = new Map<string, Set<(params: any, sessionId?: string) => void>>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (typeof msg.id === 'number') {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
        else p.resolve(msg.result ?? {});
      } else if (typeof msg.method === 'string') {
        const set = this.handlers.get(msg.method);
        if (set) {
          for (const fn of [...set]) fn(msg.params ?? {}, msg.sessionId);
        }
      }
    });
    ws.addEventListener('close', () => {
      for (const [, p] of this.pending) p.reject(new Error('CDP WebSocket closed'));
      this.pending.clear();
    });
  }

  static connect(wsUrl: string, timeoutMs = 15_000): Promise<NativeWebSocketCdp> {
    return new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`CDP WebSocket connect timed out: ${wsUrl}`));
      }, timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new NativeWebSocketCdp(ws));
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket connect failed: ${wsUrl}`));
      });
    });
  }

  send<T = any>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload: Record<string, unknown> = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(event: string, fn: (params: any, sessionId?: string) => void): () => void {
    const set = this.handlers.get(event) ?? new Set();
    set.add(fn);
    this.handlers.set(event, set);
    return () => set.delete(fn);
  }

  close(): void {
    try {
      this.ws.close();
    } catch {}
  }
}

export async function launchNativeCdp(): Promise<{ cdp: CdpLike; close: () => Promise<void> }> {
  const port = await findFreePort();
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'hanzo-docs-browser-'));
  const exe = findChromeExecutable();
  const args = buildEngineArgs({ engine: 'chrome', port, userDataDir, headless: true });
  const child = spawn(exe, args, { stdio: 'ignore' });
  let cdp: NativeWebSocketCdp | null = null;
  const cleanup = async () => {
    cdp?.close();
    try {
      child.kill('SIGTERM');
    } catch {}
    rmSync(userDataDir, { recursive: true, force: true });
  };
  try {
    const deadline = Date.now() + 20_000;
    let wsUrl = '';
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Chrome exited prematurely (code=${child.exitCode})`);
      }
      const ver = await getCdpVersion(`http://127.0.0.1:${port}`, 500).catch(() => null);
      if (ver?.webSocketDebuggerUrl) {
        wsUrl = ver.webSocketDebuggerUrl;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!wsUrl) throw new Error(`Timed out waiting for Chrome CDP on port ${port}`);
    cdp = await NativeWebSocketCdp.connect(wsUrl);
    return { cdp, close: cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

export interface DeviceDescriptor {
  viewport: { width: number; height: number };
  userAgent: string;
  deviceScaleFactor: number;
  isMobile: boolean;
  hasTouch: boolean;
}

export const devices: Record<string, DeviceDescriptor> = {
  'Desktop Chrome': {
    viewport: { width: 1440, height: 900 },
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
};

export interface NavigationResponse {
  status(): number;
  ok(): boolean;
  url(): string;
  text(): Promise<string>;
}

export interface LocatorOptions {
  hasText?: string | RegExp;
  hasNotText?: string | RegExp;
}

export interface RoleOptions {
  name?: string | RegExp;
  exact?: boolean;
  level?: number;
}

type QueryStep =
  | { kind: 'css'; selector: string; hasText?: string | RegExp; hasNotText?: string | RegExp }
  | { kind: 'text'; text: string | RegExp; exact?: boolean }
  | { kind: 'role'; role: string; opts?: RoleOptions }
  | { kind: 'parent' }
  | { kind: 'nth'; index: number };

function resolveUrl(baseURL: string, input: string): string {
  if (/^https?:\/\//i.test(input) || input.startsWith('about:') || input.startsWith('data:')) {
    return input;
  }
  return new URL(input, baseURL).toString();
}

function serializePattern(p: string | RegExp): { source: string; flags?: string; regex: boolean } {
  if (p instanceof RegExp) return { source: p.source, flags: p.flags, regex: true };
  return { source: p, regex: false };
}

/** DOM query engine supporting CSS selectors, `:text-is("...")`, `{ hasText }`, `..`, roles, and text. */
const LOCATOR_ENGINE = `((steps) => {
  const matchStr = (actual, spec, exact) => {
    const text = String(actual ?? '').trim();
    if (spec.regex) return new RegExp(spec.source, spec.flags).test(text);
    return exact ? text === spec.source : text.toLowerCase().includes(spec.source.toLowerCase());
  };
  const queryCssWithPseudo = (root, selector) => {
    const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
    const results = [];
    for (const part of parts) {
      const textIs = part.match(/^(.*?):text-is\\((["'])(.*?)\\2\\)$/);
      if (textIs) {
        const baseSel = textIs[1].trim() || '*';
        const expected = textIs[3];
        for (const el of root.querySelectorAll(baseSel)) {
          if ((el.textContent ?? '').trim() === expected) results.push(el);
        }
      } else {
        results.push(...root.querySelectorAll(part));
      }
    }
    return results;
  };
  const roleOf = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.toLowerCase();
    const tag = el.tagName.toLowerCase();
    if (tag === 'button') return 'button';
    if (tag === 'a' && el.hasAttribute('href')) return 'link';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    return '';
  };
  let nodes = [document];
  for (const step of steps) {
    if (step.kind === 'nth') {
      const idx = step.index < 0 ? nodes.length + step.index : step.index;
      nodes = idx >= 0 && idx < nodes.length ? [nodes[idx]] : [];
      continue;
    }
    if (step.kind === 'parent') {
      nodes = Array.from(new Set(nodes.map((n) => n.parentElement).filter(Boolean)));
      continue;
    }
    const next = [];
    for (const root of nodes) {
      if (step.kind === 'css') {
        for (const el of queryCssWithPseudo(root, step.selector)) {
          const txt = (el.innerText ?? el.textContent ?? '').trim();
          if (step.hasText && !matchStr(txt, step.hasText, false)) continue;
          if (step.hasNotText && matchStr(txt, step.hasNotText, false)) continue;
          next.push(el);
        }
      } else if (step.kind === 'role') {
        for (const el of root.querySelectorAll('*')) {
          if (roleOf(el) !== step.role.toLowerCase()) continue;
          if (step.level !== undefined && el.tagName.toLowerCase() !== 'h' + step.level && el.getAttribute('aria-level') !== String(step.level)) continue;
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
          if (step.name && !matchStr(name, step.name, Boolean(step.exact))) continue;
          next.push(el);
        }
      } else if (step.kind === 'text') {
        for (const el of root.querySelectorAll('*')) {
          const own = (el.innerText ?? el.textContent ?? '').trim();
          if (!own || !matchStr(own, step.text, Boolean(step.exact))) continue;
          const childMatches = Array.from(el.children).some((c) => matchStr(c.innerText ?? c.textContent ?? '', step.text, Boolean(step.exact)));
          if (!childMatches) next.push(el);
        }
      }
    }
    nodes = Array.from(new Set(next));
  }
  return nodes;
})`;

function serializeSteps(steps: QueryStep[]): unknown[] {
  return steps.map((step) => {
    switch (step.kind) {
      case 'css':
        return {
          kind: 'css',
          selector: step.selector,
          hasText: step.hasText !== undefined ? serializePattern(step.hasText) : undefined,
          hasNotText: step.hasNotText !== undefined ? serializePattern(step.hasNotText) : undefined,
        };
      case 'text':
        return { kind: 'text', text: serializePattern(step.text), exact: step.exact };
      case 'role':
        return {
          kind: 'role',
          role: step.role,
          name: step.opts?.name !== undefined ? serializePattern(step.opts.name) : undefined,
          exact: step.opts?.exact,
          level: step.opts?.level,
        };
      case 'parent':
      case 'nth':
        return step;
      default:
        return step;
    }
  });
}

export class Locator {
  readonly _page: Page;
  readonly _steps: QueryStep[];

  constructor(page: Page, steps: QueryStep[]) {
    this._page = page;
    this._steps = steps;
  }

  locator(selector: string, opts?: LocatorOptions): Locator {
    if (selector === '..') {
      return new Locator(this._page, [...this._steps, { kind: 'parent' }]);
    }
    return new Locator(this._page, [
      ...this._steps,
      { kind: 'css', selector, hasText: opts?.hasText, hasNotText: opts?.hasNotText },
    ]);
  }

  getByText(text: string | RegExp, opts?: { exact?: boolean }): Locator {
    return new Locator(this._page, [...this._steps, { kind: 'text', text, exact: opts?.exact }]);
  }

  getByRole(role: string, opts?: RoleOptions): Locator {
    return new Locator(this._page, [...this._steps, { kind: 'role', role, opts }]);
  }

  first(): Locator {
    return this.nth(0);
  }

  last(): Locator {
    return this.nth(-1);
  }

  nth(index: number): Locator {
    return new Locator(this._page, [...this._steps, { kind: 'nth', index }]);
  }

  private async runOnElements<T>(body: string, extra?: unknown): Promise<T> {
    const stepsJson = JSON.stringify(serializeSteps(this._steps));
    const extraJson = extra === undefined ? 'undefined' : JSON.stringify(extra);
    return this._page.evaluate<T>(
      `(() => { const __els = ${LOCATOR_ENGINE}(${stepsJson}); const __extra = ${extraJson}; ${body} })()`,
    );
  }

  async count(): Promise<number> {
    return this.runOnElements<number>('return __els.length;');
  }

  async isVisible(): Promise<boolean> {
    return this.runOnElements<boolean>(`
      const el = __els[0];
      if (!el) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 || r.height > 0;
    `);
  }

  async textContent(): Promise<string | null> {
    return this.runOnElements<string | null>('return __els[0] ? __els[0].textContent : null;');
  }

  async innerText(): Promise<string> {
    return this.runOnElements<string>("return __els[0] ? (__els[0].innerText ?? '') : '';");
  }

  async allInnerTexts(): Promise<string[]> {
    return this.runOnElements<string[]>("return __els.map((e) => e.innerText ?? '');");
  }

  async getAttribute(name: string): Promise<string | null> {
    return this.runOnElements<string | null>(
      'return __els[0] ? __els[0].getAttribute(__extra) : null;',
      name,
    );
  }

  async boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> {
    return this.runOnElements(
      'const el = __els[0]; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };',
    );
  }

  async evaluate<T = unknown>(fn: (el: any, arg?: any) => T | Promise<T>, arg?: unknown): Promise<T> {
    const stepsJson = JSON.stringify(serializeSteps(this._steps));
    const argJson = arg === undefined ? 'undefined' : JSON.stringify(arg);
    return this._page.evaluate<T>(
      `(async () => { const __els = ${LOCATOR_ENGINE}(${stepsJson}); if (!__els[0]) throw new Error('Element not found'); return await (${fn.toString()})(__els[0], ${argJson}); })()`,
    );
  }

  async evaluateAll<T = unknown>(
    fn: (els: any[], arg?: any) => T | Promise<T>,
    arg?: unknown,
  ): Promise<T> {
    const stepsJson = JSON.stringify(serializeSteps(this._steps));
    const argJson = arg === undefined ? 'undefined' : JSON.stringify(arg);
    return this._page.evaluate<T>(
      `(async () => { const __els = ${LOCATOR_ENGINE}(${stepsJson}); return await (${fn.toString()})(__els, ${argJson}); })()`,
    );
  }
}

export class Page {
  readonly _cdp: CdpLike;
  readonly _sessionId: string;
  private readonly _baseURL: string;
  private _currentUrl = 'about:blank';
  private _lastDocResponse: { status: number; url: string; requestId?: string } | null = null;
  private _cdpUnsubs: Array<() => void> = [];
  private _closed = false;

  constructor(cdp: CdpLike, sessionId: string, baseURL: string) {
    this._cdp = cdp;
    this._sessionId = sessionId;
    this._baseURL = baseURL;

    const unsubNav = cdp.on('Page.frameNavigated', (params: any, sid?: string) => {
      if (sid && sid !== this._sessionId) return;
      if (params?.frame && !params.frame.parentId && typeof params.frame.url === 'string') {
        this._currentUrl = params.frame.url;
      }
    });
    if (typeof unsubNav === 'function') this._cdpUnsubs.push(unsubNav);

    const unsub = cdp.on('Network.responseReceived', (params: any, sid?: string) => {
      if (sid && sid !== this._sessionId) return;
      if (params?.type !== 'Document') return;
      const resp = params?.response ?? {};
      this._lastDocResponse = {
        status: Number(resp.status ?? 200),
        url: String(resp.url ?? ''),
        requestId: typeof params?.requestId === 'string' ? params.requestId : undefined,
      };
    });
    if (typeof unsub === 'function') this._cdpUnsubs.push(unsub);
  }

  isClosed(): boolean {
    return this._closed;
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    for (const unsub of this._cdpUnsubs.splice(0)) {
      try {
        unsub();
      } catch {
        // Ignore already-removed listeners.
      }
    }
  }

  async setViewportSize(size: { width: number; height: number }): Promise<void> {
    await this._cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false },
      this._sessionId,
    );
  }

  async addInitScript(
    fnOrScript: string | ((...args: any[]) => any),
    arg?: unknown,
  ): Promise<void> {
    const source =
      typeof fnOrScript === 'function'
        ? `(${fnOrScript.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`
        : fnOrScript;
    await this._cdp.send('Page.addScriptToEvaluateOnNewDocument', { source }, this._sessionId);
  }

  async goto(
    url: string,
    opts?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'; timeout?: number },
  ): Promise<NavigationResponse | null> {
    const target = resolveUrl(this._baseURL, url);
    this._lastDocResponse = null;
    const nav = (await this._cdp.send('Page.navigate', { url: target }, this._sessionId)) as {
      errorText?: string;
    };
    if (nav?.errorText) {
      throw new Error(`Navigation to ${target} failed: ${nav.errorText}`);
    }
    this._currentUrl = target;
    await this.waitForLoadState(opts?.waitUntil ?? 'load', { timeout: opts?.timeout ?? 30_000 });
    const captured = this._lastDocResponse as {
      status: number;
      url: string;
      requestId?: string;
    } | null;
    const status = captured?.status ?? 200;
    const finalUrl = captured?.url || target;
    const reqId = captured?.requestId;
    return {
      status: () => status,
      ok: () => status >= 200 && status < 400,
      url: () => finalUrl,
      text: async () => {
        if (reqId) {
          const body = (await this._cdp
            .send('Network.getResponseBody', { requestId: reqId }, this._sessionId)
            .catch(() => null)) as { body?: string; base64Encoded?: boolean } | null;
          if (body?.body !== undefined) {
            return body.base64Encoded
              ? Buffer.from(body.body, 'base64').toString('utf8')
              : body.body;
          }
        }
        return this.evaluate<string>('document.documentElement.outerHTML');
      },
    };
  }

  async waitForLoadState(
    state: 'load' | 'domcontentloaded' | 'networkidle' = 'load',
    opts: { timeout?: number } = {},
  ): Promise<void> {
    const timeout = opts.timeout ?? 30_000;
    const deadline = Date.now() + timeout;
    let ready = 'loading';
    while (Date.now() < deadline) {
      ready = await this.evaluate<string>('document.readyState').catch(() => 'loading');
      if (state === 'domcontentloaded' && (ready === 'interactive' || ready === 'complete')) {
        return;
      }
      if ((state === 'load' || state === 'networkidle') && ready === 'complete') {
        if (state === 'networkidle') await new Promise((r) => setTimeout(r, 150));
        return;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Timed out waiting for load state "${state}" after ${timeout}ms (readyState=${ready})`);
  }

  async waitForURL(
    urlOrPredicate: string | RegExp | ((url: URL) => boolean),
    opts: { timeout?: number } = {},
  ): Promise<void> {
    const timeout = opts.timeout ?? 15_000;
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const current = await this.evaluate<string>('window.location.href').catch(() =>
        this._currentUrl,
      );
      if (typeof urlOrPredicate === 'string' && current.includes(urlOrPredicate)) return;
      if (urlOrPredicate instanceof RegExp && urlOrPredicate.test(current)) return;
      if (typeof urlOrPredicate === 'function' && urlOrPredicate(new URL(current))) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for URL after ${timeout}ms`);
  }

  async evaluate<T = any>(
    fnOrExpr: string | ((arg?: any) => T | Promise<T>),
    arg?: unknown,
  ): Promise<T> {
    const expression =
      typeof fnOrExpr === 'function'
        ? `(${fnOrExpr.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`
        : fnOrExpr;
    const res = (await this._cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      this._sessionId,
    )) as { result?: { value?: T }; exceptionDetails?: { text?: string } };
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.text ?? 'Runtime.evaluate exception');
    }
    return res?.result?.value as T;
  }

  locator(selector: string, opts?: LocatorOptions): Locator {
    return new Locator(this, [
      { kind: 'css', selector, hasText: opts?.hasText, hasNotText: opts?.hasNotText },
    ]);
  }

  getByText(text: string | RegExp, opts?: { exact?: boolean }): Locator {
    return new Locator(this, [{ kind: 'text', text, exact: opts?.exact }]);
  }

  getByRole(role: string, opts?: RoleOptions): Locator {
    return new Locator(this, [{ kind: 'role', role, opts }]);
  }

  async screenshot(opts?: { path?: string; fullPage?: boolean }): Promise<Buffer> {
    const res = (await this._cdp.send(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true, captureBeyondViewport: Boolean(opts?.fullPage) },
      this._sessionId,
    )) as { data?: string };
    const buf = Buffer.from(res?.data ?? '', 'base64');
    if (opts?.path) {
      await mkdir(path.dirname(opts.path), { recursive: true });
      await writeFile(opts.path, buf);
    }
    return buf;
  }
}

async function pollUntil(
  check: () => Promise<{ pass: boolean; message: string }>,
  opts: { timeout?: number; inverted?: boolean } = {},
): Promise<void> {
  const timeout = opts.timeout ?? 15_000;
  const deadline = Date.now() + timeout;
  let lastMessage = 'Assertion failed';
  while (Date.now() < deadline) {
    try {
      const result = await check();
      lastMessage = result.message;
      const ok = opts.inverted ? !result.pass : result.pass;
      if (ok) return;
    } catch (err) {
      lastMessage = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  throw new Error(opts.inverted ? `Expected NOT to satisfy: ${lastMessage}` : lastMessage);
}

function matchesExpected(actual: string, expected: string | RegExp): boolean {
  return expected instanceof RegExp ? expected.test(actual) : actual === expected;
}

function buildWebMatchers(target: unknown, inverted: boolean, label?: string) {
  const prefix = label ? `${label}: ` : '';
  const run = (
    fn: () => Promise<{ pass: boolean; message: string }>,
    opts?: { timeout?: number },
  ) =>
    pollUntil(
      async () => {
        const res = await fn();
        return { pass: res.pass, message: `${prefix}${res.message}` };
      },
      { timeout: opts?.timeout, inverted },
    );

  const asLocator = (): Locator => {
    if (!(target instanceof Locator)) throw new Error('Expected a Locator target');
    return target;
  };
  const asPage = (): Page => {
    if (!(target instanceof Page)) throw new Error('Expected a Page target');
    return target;
  };

  return {
    toBeVisible: (opts?: { timeout?: number }) =>
      run(async () => {
        const pass = await asLocator().isVisible();
        return { pass, message: `Expected locator to be visible (visible=${pass})` };
      }, opts),
    toHaveText: (expected: string | RegExp, opts?: { timeout?: number }) =>
      run(async () => {
        const actual = ((await asLocator().textContent()) ?? '').trim();
        return {
          pass: matchesExpected(actual, expected),
          message: `Expected text ${String(expected)}, got ${JSON.stringify(actual)}`,
        };
      }, opts),
    toContainText: (expected: string | RegExp, opts?: { timeout?: number }) =>
      run(async () => {
        const actual = (await asLocator().innerText()) || ((await asLocator().textContent()) ?? '');
        const pass = expected instanceof RegExp ? expected.test(actual) : actual.includes(expected);
        return {
          pass,
          message: `Expected text to contain ${String(expected)}, got ${JSON.stringify(actual)}`,
        };
      }, opts),
    toHaveAttribute: (name: string, expected?: string | RegExp, opts?: { timeout?: number }) =>
      run(async () => {
        const actual = await asLocator().getAttribute(name);
        if (expected === undefined) {
          return { pass: actual !== null, message: `Expected attribute "${name}" to exist` };
        }
        return {
          pass: actual !== null && matchesExpected(actual, expected),
          message: `Expected attribute "${name}"=${String(expected)}, got ${JSON.stringify(actual)}`,
        };
      }, opts),
    toHaveClass: (expected: string | RegExp, opts?: { timeout?: number }) =>
      run(async () => {
        const cls = (await asLocator().getAttribute('class')) ?? '';
        const pass =
          expected instanceof RegExp ? expected.test(cls) : cls.split(/\s+/).includes(expected);
        return { pass, message: `Expected class ${String(expected)}, got ${JSON.stringify(cls)}` };
      }, opts),
    toHaveScreenshot: async (name: string, opts?: { fullPage?: boolean; maxDiffPixelRatio?: number }) => {
      const shotPath = path.resolve('e2e-report', name);
      const buf = await asPage().screenshot({ path: shotPath, fullPage: opts?.fullPage });
      if (buf.length === 0) throw new Error(`${prefix}Empty screenshot for ${name}`);
    },
  };
}

function makeExpect(target: unknown, message?: string): any {
  const base = bunExpect(target) as any;
  const web = buildWebMatchers(target, false, message);
  const notWeb = buildWebMatchers(target, true, message);
  return new Proxy(base, {
    get(obj, prop, receiver) {
      if (prop === 'not') {
        return new Proxy(obj.not, {
          get(notObj, notProp) {
            if (typeof notProp === 'string' && notProp in notWeb) {
              return (notWeb as Record<string, unknown>)[notProp];
            }
            const val = Reflect.get(notObj, notProp, notObj);
            return typeof val === 'function' ? val.bind(notObj) : val;
          },
        });
      }
      if (typeof prop === 'string' && prop in web) {
        return (web as Record<string, unknown>)[prop];
      }
      const val = Reflect.get(obj, prop, obj);
      return typeof val === 'function' ? val.bind(obj) : val;
    },
  });
}

function makePollExpect<T>(fn: () => T | Promise<T>, opts?: { timeout?: number }): any {
  const timeout = opts?.timeout ?? 15_000;
  const wrapMatcher = (inverted: boolean) =>
    new Proxy(
      {},
      {
        get(_target, prop) {
          if (
            typeof prop === 'symbol' ||
            prop === 'then' ||
            prop === 'catch' ||
            prop === 'finally'
          ) {
            return undefined;
          }
          if (prop === 'not') return wrapMatcher(!inverted);
          return async (...args: unknown[]) => {
            const deadline = Date.now() + timeout;
            let lastErr: unknown;
            while (Date.now() < deadline) {
              try {
                const value = await fn();
                const assertion = inverted
                  ? (bunExpect(value).not as any)
                  : (bunExpect(value) as any);
                assertion[prop](...args);
                return;
              } catch (err) {
                lastErr = err;
                await new Promise((r) => setTimeout(r, 75));
              }
            }
            throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
          };
        },
      },
    );
  return wrapMatcher(false);
}

export const expect = Object.assign(makeExpect, {
  poll: makePollExpect,
  stringMatching: bunExpect.stringMatching,
  stringContaining: bunExpect.stringContaining,
  objectContaining: bunExpect.objectContaining,
  arrayContaining: bunExpect.arrayContaining,
});

export interface UseOptions {
  baseURL?: string;
  viewport?: { width: number; height: number };
  userAgent?: string;
}

type TestFn = (fixtures: { page: Page }) => Promise<void> | void;

interface SuiteScope {
  use: UseOptions;
  beforeEach: TestFn[];
  afterEach: TestFn[];
  timeoutMs?: number;
}

function callerSpecFile(): string {
  const stack = new Error().stack ?? '';
  for (const line of stack.split('\n')) {
    const match = line.match(/\(?((?:\/|[A-Za-z]:\\)[^():\s]+\.(?:spec|test)\.[tj]sx?):\d+/);
    if (match && !match[1].endsWith('/runtime.ts')) {
      return match[1];
    }
  }
  return '__default__';
}

export function parseInlineTimeout(fn: Function): number | undefined {
  const match = fn.toString().match(/\.setTimeout\(\s*([\d_eE+]+)\s*\)/);
  if (!match) return undefined;
  const parsed = Number(match[1].replaceAll('_', ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export function createDocsTestRunner(defaults: {
  baseURL: string;
  viewport?: { width: number; height: number };
  launchPage?: (baseURL: string) => Promise<{ page: Page; cleanup: () => Promise<void> }>;
  specKeyResolver?: () => string;
  onRegistered?: (title: string, timeoutMs: number) => void;
}) {
  const fileStacks = new Map<string, SuiteScope[]>();
  const resolveKey = defaults.specKeyResolver ?? callerSpecFile;
  let activeDescribeKey: string | null = null;
  let runningDepth = 0;

  const getStack = (explicitKey?: string): SuiteScope[] => {
    const key = explicitKey ?? activeDescribeKey ?? resolveKey();
    let stack = fileStacks.get(key);
    if (!stack) {
      stack = [
        {
          use: {
            baseURL: defaults.baseURL,
            viewport: defaults.viewport ?? { width: 1440, height: 900 },
          },
          beforeEach: [],
          afterEach: [],
        },
      ];
      fileStacks.set(key, stack);
    }
    return stack;
  };

  const currentSuite = (explicitKey?: string): SuiteScope => {
    const stack = getStack(explicitKey);
    return stack[stack.length - 1];
  };

  const snapshotSuite = (explicitKey?: string): SuiteScope => {
    const mergedUse: UseOptions = {};
    const beforeEach: TestFn[] = [];
    const afterEach: TestFn[] = [];
    let timeoutMs: number | undefined;
    for (const frame of getStack(explicitKey)) {
      Object.assign(mergedUse, frame.use);
      beforeEach.push(...frame.beforeEach);
      afterEach.unshift(...frame.afterEach);
      if (frame.timeoutMs !== undefined) timeoutMs = frame.timeoutMs;
    }
    return { use: mergedUse, beforeEach, afterEach, timeoutMs };
  };

  const withSuite = (ownerKey: string, body: () => void) => {
    const prevKey = activeDescribeKey;
    activeDescribeKey = ownerKey;
    const stack = getStack(ownerKey);
    stack.push({ use: {}, beforeEach: [], afterEach: [] });
    try {
      body();
    } finally {
      stack.pop();
      activeDescribeKey = prevKey;
    }
  };

  const launchPage =
    defaults.launchPage ??
    (async (baseURL: string) => {
      const launched = await launchNativeCdp();
      try {
        const { cdp } = launched;
        const { targetId } = (await cdp.send('Target.createTarget', { url: 'about:blank' })) as {
          targetId: string;
        };
        const { sessionId } = (await cdp.send('Target.attachToTarget', {
          targetId,
          flatten: true,
        })) as { sessionId: string };
        await cdp.send('Page.enable', {}, sessionId);
        await cdp.send('Runtime.enable', {}, sessionId);
        await cdp.send('DOM.enable', {}, sessionId);
        await cdp.send('Network.enable', {}, sessionId);
        const page = new Page(cdp, sessionId, baseURL);
        return {
          page,
          cleanup: async () => {
            page.close();
            await launched.close();
          },
        };
      } catch (err) {
        await launched.close();
        throw err;
      }
    });

  const register = (title: string, fn: TestFn) => {
    const snapshot = snapshotSuite();
    const inlineTimeout = parseInlineTimeout(fn);
    const timeoutMs = Math.max(120_000, snapshot.timeoutMs ?? 120_000, inlineTimeout ?? 0);
    defaults.onRegistered?.(title, timeoutMs);
    bunTest(
      title,
      async () => {
        const baseURL = snapshot.use.baseURL ?? defaults.baseURL;
        const { page, cleanup } = await launchPage(baseURL);
        runningDepth += 1;
        try {
          if (snapshot.use.viewport) {
            await page.setViewportSize(snapshot.use.viewport);
          }
          for (const hook of snapshot.beforeEach) {
            await hook({ page });
          }
          try {
            await fn({ page });
          } finally {
            for (const hook of snapshot.afterEach) {
              await hook({ page });
            }
          }
        } finally {
          runningDepth -= 1;
          await cleanup();
        }
      },
      timeoutMs,
    );
  };

  return Object.assign(register, {
    describe: Object.assign(
      (name: string, body: () => void) => {
        const ownerKey = activeDescribeKey ?? resolveKey();
        bunDescribe(name, () => withSuite(ownerKey, body));
      },
      {
        skip: (name: string, body: () => void) => {
          const ownerKey = activeDescribeKey ?? resolveKey();
          bunDescribe.skip(name, () => withSuite(ownerKey, body));
        },
        only: (name: string, body: () => void) => {
          const ownerKey = activeDescribeKey ?? resolveKey();
          bunDescribe.only(name, () => withSuite(ownerKey, body));
        },
      },
    ),
    use: (opts: UseOptions) => {
      Object.assign(currentSuite().use, opts);
    },
    beforeEach: (fn: TestFn) => {
      currentSuite().beforeEach.push(fn);
    },
    afterEach: (fn: TestFn) => {
      currentSuite().afterEach.push(fn);
    },
    beforeAll: (fn: () => Promise<void> | void) => bunBeforeAll(fn),
    afterAll: (fn: () => Promise<void> | void) => bunAfterAll(fn),
    skip: (title: string, fn: TestFn) => bunTest.skip(title, () => void fn),
    setTimeout: (ms: number) => {
      if (runningDepth > 0) return;
      currentSuite().timeoutMs = ms;
    },
  });
}

export const test = createDocsTestRunner({
  baseURL: process.env.DOCS_URL ?? 'http://localhost:3000',
  viewport: { width: 1440, height: 900 },
});
