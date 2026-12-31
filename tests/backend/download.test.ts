import { expect, test, vi } from 'vitest';
import { config } from '@/proxy';

vi.mock('@workos-inc/authkit-nextjs', () => ({ authkitMiddleware: () => () => {} }));

test('the connector can be downloaded without signing in, and pages can not', () => {
  const needsSignIn = (path: string) => config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));
  expect(needsSignIn('/onsayso.mjs')).toBe(false);
  for (const page of ['/tools/new', '/overview', '/mjs']) expect(needsSignIn(page)).toBe(true);
});
