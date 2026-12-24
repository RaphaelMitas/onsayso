import { v } from 'convex/values';
import { action } from './_generated/server';
import { refuse } from './lib/refuse';

export const open = action({
  args: { toolId: v.id('tools') },
  handler: async (): Promise<{ url: string }> => refuse('Not built yet.'),
});

export const createToolKey = action({
  args: { toolId: v.id('tools') },
  handler: async (): Promise<{ key: string }> => refuse('Not built yet.'),
});
