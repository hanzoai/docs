import {
  createDocsTestRunner,
  devices,
  expect,
  Locator,
  Page,
} from '../../docs/e2e/runtime';

export { devices, expect, Locator, Page };

export const test = createDocsTestRunner({
  baseURL: process.env.PLATFORM_URL ?? 'http://localhost:3005',
  viewport: { width: 1440, height: 900 },
});
