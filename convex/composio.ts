import { v } from 'convex/values';
import { internalAction } from './_generated/server';
import type { Outcome } from './lib/outcome';

export const run = internalAction({
  args: { toolId: v.id('tools'), personId: v.id('people'), remoteName: v.string(), input: v.string() },
  handler: async (): Promise<Outcome> => ({ ok: false, problem: 'Cloud apps are not set up yet.' }),
});
