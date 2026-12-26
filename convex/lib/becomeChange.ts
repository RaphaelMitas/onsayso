import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

const MAX_CHOICES = 5000;

export async function forgetGoAheads(ctx: MutationCtx, action: Doc<'actions'>) {
  const waved = await ctx.db
    .query('agentSettings')
    .withIndex('by_action', (q) => q.eq('toolId', action.toolId).eq('key', action.name).eq('choice', 'run'))
    .take(MAX_CHOICES);
  for (const { _id } of waved) await ctx.db.delete('agentSettings', _id);
}

export async function askAgainAsChange(ctx: MutationCtx, action: Doc<'actions'>) {
  if (action.check === 'run') await ctx.db.patch('actions', action._id, { check: 'ask' });
  await forgetGoAheads(ctx, action);
}
