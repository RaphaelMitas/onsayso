import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

export const MIN_PEOPLE_FOR_DETAILS = 5;

export const monthOf = (time: number) => new Date(time).toISOString().slice(0, 7);

export async function countUse(
  ctx: MutationCtx,
  { toolId, personId, through }: { toolId: Id<'tools'>; personId: Id<'people'>; through: string },
) {
  const month = monthOf(Date.now());
  const seen = await ctx.db
    .query('usageSeen')
    .withIndex('by_month', (q) => q.eq('month', month).eq('toolId', toolId).eq('personId', personId))
    .unique();
  if (!seen) await ctx.db.insert('usageSeen', { month, toolId, personId });
  const row = await ctx.db
    .query('usage')
    .withIndex('by_month', (q) => q.eq('month', month).eq('toolId', toolId))
    .unique();
  const newPeople = seen ? 0 : 1;
  if (!row) {
    await ctx.db.insert('usage', { month, toolId, uses: 1, people: newPeople, agents: { [through]: 1 } });
    return;
  }
  await ctx.db.patch('usage', row._id, {
    uses: row.uses + 1,
    people: row.people + newPeople,
    agents: { ...row.agents, [through]: (row.agents[through] ?? 0) + 1 },
  });
}
