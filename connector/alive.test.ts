import { ConvexError } from 'convex/values';
import { afterEach, expect, test, vi } from 'vitest';
import { beatUntilRefused } from './alive';

const MINUTE = 60_000;

afterEach(() => {
  vi.useRealTimers();
});

test('goes on after a failed or a very late heartbeat, and ends only when the key is refused', async () => {
  vi.useFakeTimers();
  const said: string[] = [];
  const beat = vi
    .fn<() => Promise<unknown>>()
    .mockRejectedValueOnce(new Error('Server Error'))
    .mockImplementationOnce(async () => await new Promise((resolve) => setTimeout(resolve, 60 * MINUTE)))
    .mockResolvedValueOnce(null)
    .mockRejectedValue(new ConvexError('This connector key is not valid.'));
  const ended = beatUntilRefused({ beat, then: async () => {}, say: (text) => said.push(text) });
  await vi.advanceTimersByTimeAsync(30 * MINUTE);
  expect(beat).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(35 * MINUTE);
  expect(await ended).toBeInstanceOf(ConvexError);
  expect(said).toEqual(['Server Error', 'Lost the connection. Trying until it is back.', 'Connected again.']);
});

test('a tool that hangs does not hold up the heartbeat, and is not asked twice at once', async () => {
  vi.useFakeTimers();
  const beat = vi.fn(async () => null);
  const then = vi.fn(async () => await new Promise<void>((resolve) => setTimeout(resolve, 2 * MINUTE)));
  void beatUntilRefused({ beat, then, say: () => {} });
  await vi.advanceTimersByTimeAsync(2 * MINUTE + 1000);
  expect(beat).toHaveBeenCalledTimes(4);
  expect(then).toHaveBeenCalledOnce();
});
