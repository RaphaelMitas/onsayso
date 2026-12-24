import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, internalMutation, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import { hashOf, newSecret } from './lib/secrets';
import { requirePerson } from './lib/viewer';

type Key = { id: Id<'agentKeys'>; name: string; createdAt: number; lastUsedAt: number | null };

const MAX_KEYS = 20;
const MAX_NAME = 60;
const SEEN_EVERY_MS = 60_000;

async function keysOf(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('agentKeys')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('revoked', false))
    .order('desc')
    .take(MAX_KEYS);
}

export async function revokeKeys(ctx: MutationCtx, personId: Id<'people'>) {
  for (const { _id } of await keysOf(ctx, personId)) await ctx.db.patch('agentKeys', _id, { revoked: true });
}

export const list = query({
  args: {},
  handler: async (ctx): Promise<Key[]> => {
    const person = await requirePerson(ctx);
    return (await keysOf(ctx, person._id)).map((key) => ({
      id: key._id,
      name: key.name,
      createdAt: key._creationTime,
      lastUsedAt: key.lastUsedAt ?? null,
    }));
  },
});

export const create = action({
  args: { name: v.string() },
  handler: async (ctx, { name }): Promise<{ key: string }> => {
    const key = newSecret('kl');
    await ctx.runMutation(internal.agentKeys.save, { name, hash: await hashOf(key) });
    return { key };
  },
});

export const save = internalMutation({
  args: { name: v.string(), hash: v.string() },
  handler: async (ctx, args) => {
    const person = await requirePerson(ctx);
    const name = args.name.trim().slice(0, MAX_NAME);
    if (!name) refuse('Enter a name.');
    if ((await keysOf(ctx, person._id)).length === MAX_KEYS) refuse('Remove a key you no longer use first.');
    await ctx.db.insert('agentKeys', { personId: person._id, name, hash: args.hash, revoked: false });
  },
});

export const revoke = mutation({
  args: { keyId: v.id('agentKeys') },
  handler: async (ctx, { keyId }): Promise<void> => {
    const person = await requirePerson(ctx);
    const key = await ctx.db.get('agentKeys', keyId);
    if (key?.personId !== person._id) refuse('This key no longer exists.');
    await ctx.db.patch('agentKeys', keyId, { revoked: true });
  },
});

export const use = internalMutation({
  args: { hash: v.string() },
  handler: async (ctx, { hash }) => {
    const key = await ctx.db
      .query('agentKeys')
      .withIndex('by_hash', (q) => q.eq('hash', hash))
      .unique();
    if (!key || key.revoked) return null;
    if (Date.now() - (key.lastUsedAt ?? 0) > SEEN_EVERY_MS) {
      await ctx.db.patch('agentKeys', key._id, { lastUsedAt: Date.now() });
    }
    return { personId: key.personId, name: key.name };
  },
});
