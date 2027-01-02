import { describe, test } from 'bun:test';
import { type CdpLike, createDocsTestRunner, devices, expect, Page, parseInlineTimeout } from './runtime.ts';

function createMockCdp(opts: { readyState?: string; navErrorText?: string } = {}) {
  const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
  const handlers = new Map<string, Set<(params: any, sid?: string) => void>>();
  let readyState = opts.readyState ?? 'complete';
  const emit = (event: string, params: Record<string, unknown>, sid = 's1') => {
    for (const fn of handlers.get(event) ?? []) fn(params, sid);
  };
  const cdp = {
    send: async (method: string, params: Record<string, unknown> = {}) => {
      calls.push({ method, params });
      if (method === 'Page.navigate') {
        if (opts.navErrorText) return { errorText: opts.navErrorText };
        emit('Network.responseReceived', {
          requestId: 'doc-1',
          type: 'Document',
          response: { url: params.url, status: 200 },
        });
        return {};
      }
      if (method === 'Network.getResponseBody') {
        return { body: '<html><body><h1>Docs</h1></body></html>', base64Encoded: false };
      }
      if (method === 'Runtime.evaluate') {
        const expr = String(params.expression ?? '');
        if (expr === 'document.readyState') return { result: { value: readyState } };
        if (expr.includes('getComputedStyle(el)')) return { result: { value: true } };
        if (expr.includes('__els[0].textContent')) return { result: { value: 'Graph' } };
        if (expr.includes('window.location.href')) {
          return { result: { value: 'http://localhost:3000/docs/openapi/graph/' } };
        }
        return { result: { value: 1 } };
      }
      return {};
    },
    on: (event: string, fn: (params: any, sid?: string) => void) => {
      const set = handlers.get(event) ?? new Set();
      set.add(fn);
      handlers.set(event, set);
      return () => set.delete(fn);
    },
    close: () => {},
  } as unknown as CdpLike;
  return { cdp, calls, handlers, setReadyState: (s: string) => { readyState = s; } };
}

describe('docs @hanzo/browser E2E runtime', () => {
  test('provides Desktop Chrome preset and captures navigation status + HTML body', async () => {
    expect(devices['Desktop Chrome'].viewport).toEqual({ width: 1440, height: 900 });
    const { cdp, handlers } = createMockCdp();
    const page = new Page(cdp, 's1', 'http://localhost:3000');

    const res = await page.goto('/docs/openapi/graph/', { waitUntil: 'load' });
    expect(res?.status()).toBe(200);
    expect(await res?.text()).toContain('<h1>Docs</h1>');
    await expect(page.locator('h1').first()).toHaveText('Graph');
    await page.waitForURL(/\/docs\/openapi\/graph\/?$/, { timeout: 2_000 });

    const pollProxy = expect.poll(() => 42);
    expect(pollProxy.then).toBeUndefined();
    await expect.poll(() => 42, { timeout: 1_000 }).toBe(42);
    await expect.poll(() => 42, { timeout: 1_000 }).not.toBe(0);

    page.close();
    expect(page.isClosed()).toBe(true);
    expect(handlers.get('Network.responseReceived')?.size ?? 0).toBe(0);
  });

  test('rejects Page.goto on Page.navigate errorText and on load timeout', async () => {
    const errMock = createMockCdp({ navErrorText: 'net::ERR_CONNECTION_REFUSED' });
    const errPage = new Page(errMock.cdp, 's1', 'http://localhost:3000');
    await expect(errPage.goto('/docs')).rejects.toThrow('net::ERR_CONNECTION_REFUSED');
    errPage.close();

    const stallMock = createMockCdp({ readyState: 'loading' });
    const stallPage = new Page(stallMock.cdp, 's1', 'http://localhost:3000');
    await expect(stallPage.goto('/docs', { timeout: 120 })).rejects.toThrow('Timed out waiting for load state');
    stallPage.close();
  });

  test('polls document.readyState in waitForLoadState until target state arrives', async () => {
    const mock = createMockCdp({ readyState: 'loading' });
    const page = new Page(mock.cdp, 's1', 'http://localhost:3000');
    setTimeout(() => mock.setReadyState('interactive'), 40);
    await page.waitForLoadState('domcontentloaded', { timeout: 1_000 });
    setTimeout(() => mock.setReadyState('complete'), 40);
    await page.waitForLoadState('load', { timeout: 1_000 });
    page.close();
  });

  test('parses inline test.setTimeout(600_000) statically at registration time', () => {
    expect(
      parseInlineTimeout(async () => {
        // simulated test body
        const test = { setTimeout: (_ms: number) => {} };
        test.setTimeout(600_000);
      }),
    ).toBe(600_000);
  });
});

let simulatedSpec = '/e2e/webmcp.spec.ts';
const registeredTimeouts = new Map<string, number>();
let specABeforeEachRuns = 0;

const runner = createDocsTestRunner({
  baseURL: 'http://localhost:3000',
  specKeyResolver: () => simulatedSpec,
  onRegistered: (title, ms) => registeredTimeouts.set(title, ms),
  launchPage: async (baseURL) => {
    const { cdp } = createMockCdp();
    const page = new Page(cdp, 's1', baseURL);
    return { page, cleanup: async () => page.close() };
  },
});

simulatedSpec = '/e2e/webmcp.spec.ts';
runner.beforeEach(() => {
  specABeforeEachRuns += 1;
});
runner('spec-a runs its own top-level beforeEach and honors inline setTimeout', () => {
  const test = runner;
  test.setTimeout(600_000);
  expect(specABeforeEachRuns).toBe(1);
  expect(registeredTimeouts.get('spec-a runs its own top-level beforeEach and honors inline setTimeout')).toBe(600_000);
});

simulatedSpec = '/e2e/frame.spec.ts';
runner('spec-b does NOT inherit spec-a top-level beforeEach or inline setTimeout', () => {
  expect(specABeforeEachRuns).toBe(1);
  expect(registeredTimeouts.get('spec-b does NOT inherit spec-a top-level beforeEach or inline setTimeout')).toBe(120_000);
});
