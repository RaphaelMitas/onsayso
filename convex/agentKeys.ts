import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { action, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';

type Key = { id: Id<'agentKeys'>; name: string; createdAt: number; lastUsedAt: number | null };

export const list = query({ args: {}, handler: async (): Promise<Key[]> => [] });

export const create = action({
  args: { name: v.string() },
  handler: async (): Promise<{ key: string }> => refuse('Not built yet.'),
});

export const revoke = mutation({
  args: { keyId: v.id('agentKeys') },
  handler: async (): Promise<void> => refuse('Not built yet.'),
});
