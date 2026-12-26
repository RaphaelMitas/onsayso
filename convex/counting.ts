import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { MutationCtx } from './_generated/server';
import { internalMutation } from './_generated/server';
import { deedsIn, periodsOf, yesKeyFor } from './lib/counts';
import { deed } from './schema';

async function increase(ctx: MutationCtx, month: string, key: string) {
  const row = await ctx.db
    .query('counts')
    .withIndex('by_month', (q) => q.eq('month', month).eq('key', key))
    .unique();
  if (row) await ctx.db.patch('counts', row._id, { count: row.count + 1 });
  else await ctx.db.insert('counts', { month, key, count: 1 });
}

export const add = internalMutation({
  args: { month: v.string(), personId: v.id('people'), did: v.array(deed), key: v.optional(v.string()) },
  handler: async (ctx, { month, personId, did, key }) => {
    if (key) await increase(ctx, month, key);
    const seen = await deedsIn(ctx, month, personId);
    const fresh = did.filter((each) => !seen?.did.includes(each));
    if (fresh.length === 0) return;
    if (seen) await ctx.db.patch('monthSeen', seen._id, { did: [...seen.did, ...fresh] });
    else await ctx.db.insert('monthSeen', { month, personId, did: fresh });
    for (const each of fresh) await increase(ctx, month, `people.${each}`);
  },
});

export const yes = internalMutation({
  args: { requestId: v.id('requests'), decidedAt: v.number() },
  handler: async (ctx, { requestId, decidedAt }) => {
    const request = await ctx.db.get('requests', requestId);
    const stillStands = request?.status === 'approved' && request.decidedAt === decidedAt;
    if (!stillStands || request.decidedBy === request.personId) return;
    const { personId } = request;
    const key = yesKeyFor(decidedAt - request._creationTime);
    for (const month of await periodsOf(ctx, request, decidedAt)) {
      await ctx.scheduler.runAfter(0, internal.counting.add, { month, personId, did: ['yes'], key });
    }
  },
});
