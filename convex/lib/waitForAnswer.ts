import type { Progress } from '../mcpData';

const POLL_MS = 1000;

export async function waitForAnswer(look: () => Promise<Progress>, waitMs: number) {
  const until = Date.now() + waitMs;
  for (;;) {
    const progress = await look();
    if (progress.type !== 'waiting' || Date.now() >= until) return progress;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
