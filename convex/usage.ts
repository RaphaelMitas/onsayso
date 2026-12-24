import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { query } from './_generated/server';
import { loadSettings } from './lib/settings';
import { MIN_PEOPLE_FOR_DETAILS } from './lib/usage';
import { requirePerson } from './lib/viewer';
import { visibleTools } from './tools';

async function toolsVisibleTo(ctx: QueryCtx, person: Doc<'people'>) {
  const { usageVisibility } = await loadSettings(ctx);
  const tools = await visibleTools(ctx);
  if (person.isAdmin || usageVisibility === 'everyone') return tools;
  return usageVisibility === 'owners' ? tools.filter((tool) => tool.ownerId === person._id) : [];
}

export const canSee = query({
  args: {},
  handler: async (ctx) => (await toolsVisibleTo(ctx, await requirePerson(ctx))).length > 0,
});

export const month = query({
  args: { month: v.string() },
  handler: async (ctx, args) => {
    const tools = await toolsVisibleTo(ctx, await requirePerson(ctx));
    const rows = await Promise.all(
      tools.map(async (tool) => {
        const row = await ctx.db
          .query('usage')
          .withIndex('by_month', (q) => q.eq('month', args.month).eq('toolId', tool._id))
          .unique();
        const card = { slug: tool.slug, name: tool.name };
        if (!row) return { ...card, hidden: false as const, uses: 0, through: [] };
        if (row.people < MIN_PEOPLE_FOR_DETAILS) return { ...card, hidden: true as const, uses: null, through: [] };
        const through = Object.entries(row.agents)
          .map(([name, uses]) => ({ name, uses }))
          .sort((a, b) => b.uses - a.uses);
        return { ...card, hidden: false as const, uses: row.uses, through };
      }),
    );
    return { minPeople: MIN_PEOPLE_FOR_DETAILS, tools: rows.sort((a, b) => (b.uses ?? -1) - (a.uses ?? -1)) };
  },
});
