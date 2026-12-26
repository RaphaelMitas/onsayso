import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { mutation } from './_generated/server';
import { refuse } from './lib/refuse';
import { requirePerson } from './lib/viewer';
import { agentChoice } from './schema';
import { actionsOf } from './tools';

export async function saveChoice(
  ctx: MutationCtx,
  args: { personId: Id<'people'>; toolId: Id<'tools'>; key: string; choice: 'run' | 'ask' | 'never' | null },
) {
  const { personId, toolId, key, choice } = args;
  const existing = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('toolId', toolId).eq('key', key))
    .unique();
  if (choice === null) {
    if (existing) await ctx.db.delete('agentSettings', existing._id);
  } else if (existing) await ctx.db.patch('agentSettings', existing._id, { choice });
  else await ctx.db.insert('agentSettings', { personId, toolId, key, choice });
}

export const set = mutation({
  args: { toolId: v.id('tools'), action: v.string(), choice: v.union(agentChoice, v.null()) },
  handler: async (ctx, { toolId, action, choice }) => {
    const person = await requirePerson(ctx);
    const known = (await actionsOf(ctx, toolId)).find((candidate) => candidate.name === action);
    if (!known) refuse('This action no longer exists.');
    if (known.check === 'people') refuse('The owner keeps this for people only.');
    if (choice === 'run' && known.check === 'always') refuse('The owner wants a check every time.');
    await saveChoice(ctx, { personId: person._id, toolId, key: action, choice });
  },
});
