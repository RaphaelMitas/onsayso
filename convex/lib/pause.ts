import type { QueryCtx } from '../_generated/server';
import { nameOf } from './present';
import { loadSettings } from './settings';

export async function pauseOf(ctx: QueryCtx) {
  const { agentsPaused } = await loadSettings(ctx);
  return agentsPaused
    ? { by: (await nameOf(ctx, agentsPaused.by)) ?? '', at: agentsPaused.at, reason: agentsPaused.reason }
    : null;
}

export async function pausedProblem(ctx: QueryCtx) {
  const pause = await pauseOf(ctx);
  return (
    pause &&
    `Nothing was done: ${pause.by} paused all AI apps for the whole company. Reason: “${pause.reason}”. The tools still work in the browser. Tell the person this, and do not try again until they say it is over.`
  );
}
