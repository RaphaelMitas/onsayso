import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Outcome } from '../convex/lib/outcome';
import { work } from './work';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const claimedAfter = async (ms: number) => {
  const perform = vi.fn(async (): Promise<Outcome> => ({ ok: true, text: 'Restarted' }));
  const report = vi.fn(async () => {});
  const claim = async () => {
    vi.advanceTimersByTime(ms);
    return { action: 'restart' };
  };
  await work({ claim, perform, report });
  return { perform, report };
};

test('a job runs when the answer to the claim is quick', async () => {
  const { perform, report } = await claimedAfter(9000);
  expect(perform).toHaveBeenCalledOnce();
  expect(report).toHaveBeenCalledWith({ ok: true, text: 'Restarted' });
});

test('a job that arrives late after a reconnect never runs, and the gateway hears that nothing happened', async () => {
  const { perform, report } = await claimedAfter(11_000);
  expect(perform).not.toHaveBeenCalled();
  expect(report).toHaveBeenCalledWith({ ok: false, problem: expect.stringContaining('nothing happened') });
});
