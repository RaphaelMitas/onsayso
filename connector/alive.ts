import { ConvexError } from 'convex/values';
import { messageOf } from './terminal.ts';

const HEARTBEAT_MS = 30_000;
const LATE_MS = 15_000;

export const wait = async (ms: number) => await new Promise<'late'>((resolve) => setTimeout(() => resolve('late'), ms));

export async function beatUntilRefused(beat: () => Promise<unknown>, say: (text: string) => void) {
  for (;;) {
    await wait(HEARTBEAT_MS);
    const beating = beat().then(
      () => null,
      (error: unknown) => error,
    );
    const isLate = (await Promise.race([beating, wait(LATE_MS)])) === 'late';
    if (isLate) say('Lost the connection. Trying until it is back.');
    const problem = await beating;
    if (problem instanceof ConvexError) return problem;
    if (problem) say(messageOf(problem));
    else if (isLate) say('Connected again.');
  }
}
