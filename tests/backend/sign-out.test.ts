import { beforeEach, expect, test, vi } from 'vitest';
import { leave, rememberDevice } from '@/app/actions';

const { jar, fetchMutation, redirect } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  fetchMutation: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock('convex/nextjs', () => ({ fetchMutation }));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock('@workos-inc/authkit-nextjs', () => ({}));
vi.mock('@/lib/session', () => ({ sessionToken: async () => 'token of Mira' }));
vi.mock('@/lib/demo', () => ({ isDemo: true, stopPlaying: async () => {} }));

const ENDPOINT = 'https://web.push.apple.com/phone';

beforeEach(async () => {
  vi.resetAllMocks();
  jar.clear();
  await rememberDevice(ENDPOINT);
});

test('signing out stops the messages from the server, without asking the browser', async () => {
  fetchMutation.mockResolvedValue(null);
  await leave();
  expect(fetchMutation).toHaveBeenCalledWith(expect.anything(), { endpoint: ENDPOINT }, { token: 'token of Mira' });
  expect(redirect).toHaveBeenCalledWith('/');
  expect(jar.size).toBe(0);
});

test.each([
  ['does not answer', () => new Promise(() => {})],
  ['fails', () => Promise.reject(new Error('down'))],
])('signing out goes on when the database %s', async (_, answer) => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchMutation.mockImplementation(answer);
  const leaving = leave();
  await vi.advanceTimersByTimeAsync(3000);
  await leaving;
  expect(redirect).toHaveBeenCalledWith('/');
  vi.useRealTimers();
});
