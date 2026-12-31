import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { query } from './_generated/server';
import { activePeople } from './lib/access';
import { countsOf, reached } from './lib/counts';
import { monthBefore, showsNumbers, usageIn } from './lib/months';
import { loadSettings } from './lib/settings';
import { MIN_PEOPLE_FOR_DETAILS } from './lib/usage';
import { isOthersTable } from './lib/tableWords';
import { requirePerson } from './lib/viewer';
import { visibleTools } from './tools';

export async function seesAllNumbers(ctx: QueryCtx, person: Doc<'people'>) {
  return person.isAdmin || (await loadSettings(ctx)).usageVisibility === 'everyone';
}

async function toolsVisibleTo(ctx: QueryCtx, person: Doc<'people'>) {
  const { usageVisibility } = await loadSettings(ctx);
  const tools = await visibleTools(ctx);
  if (await seesAllNumbers(ctx, person)) return tools;
  return usageVisibility === 'owners' ? tools.filter((tool) => tool.ownerId === person._id) : [];
}

export const canSee = query({
  args: {},
  handler: async (ctx) => (await toolsVisibleTo(ctx, await requirePerson(ctx))).length > 0,
});

async function rowsByTool(ctx: QueryCtx, month: string) {
  return new Map((await usageIn(ctx, month)).map((row) => [row.toolId, row]));
}

const byUses = (a: { uses: number | null }, b: { uses: number | null }) => (b.uses ?? -1) - (a.uses ?? -1);

export const month = query({
  args: { month: v.string() },
  handler: async (ctx, args) => {
    const person = await requirePerson(ctx);
    const now = await rowsByTool(ctx, args.month);
    const tools = (await toolsVisibleTo(ctx, person)).filter(
      (tool) => !isOthersTable(tool, person) || now.has(tool._id),
    );
    const before = await rowsByTool(ctx, monthBefore(args.month, 1));
    const total = (await activePeople(ctx)).length;
    const rows = tools.map((tool) => {
      const row = now.get(tool._id);
      const card = { slug: tool.slug, name: tool.name };
      if (!row) return { ...card, hidden: false as const, uses: 0, people: null, through: [] };
      if (!showsNumbers(row)) return { ...card, hidden: true as const, uses: null, people: null, through: [] };
      const through = Object.entries(row.agents)
        .map(([name, uses]) => ({ name, uses }))
        .filter(({ uses }) => uses >= MIN_PEOPLE_FOR_DETAILS)
        .sort(byUses);
      return { ...card, hidden: false as const, uses: row.uses, people: reached(row.people, total), through };
    });
    const sum = (rowOf: typeof now) =>
      tools
        .flatMap((tool) => rowOf.get(tool._id) ?? [])
        .filter(showsNumbers)
        .reduce((uses, row) => uses + row.uses, 0);
    return {
      minPeople: MIN_PEOPLE_FOR_DETAILS,
      total: { uses: sum(now), before: sum(before) },
      people: (await seesAllNumbers(ctx, person))
        ? reached((await countsOf(ctx, args.month)).get('people.use'), total)
        : null,
      tools: rows.sort(byUses),
    };
  },
});
