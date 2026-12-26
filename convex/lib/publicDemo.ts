import type { MutationCtx } from '../_generated/server';
import { env } from '../_generated/server';
import { limits } from './limits';
import { refuse } from './refuse';

export const isPublicDemo = () => env.DEMO_JWKS !== undefined && env.PUBLIC_DEMO === 'yes';

export async function spendPublicDemo(ctx: MutationCtx, what: 'demoWrites' | 'demoRestarts') {
  if (!isPublicDemo()) return;
  const { ok } = await limits.limit(ctx, what);
  if (!ok) refuse('Many people are trying this demo right now. Try again in a few minutes.');
}
