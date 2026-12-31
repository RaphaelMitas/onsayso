import { v } from 'convex/values';
import { query } from './_generated/server';
import { grantsOn, levelsWith, newRoster } from './lib/access';
import type { Use } from './lib/limitRule';
import { limitFieldsOf, USES_READ } from './lib/limitRule';
import { lastDayOf, latestUses } from './lib/ownerLimit';
import { requirePerson, requireToolRunner } from './lib/viewer';
import { actionsOf } from './tools';

const MAX_TOOLS = 500;

function numbered() {
  const seen: unknown[] = [];
  return (value: unknown) => {
    if (!seen.includes(value)) seen.push(value);
    return seen.indexOf(value);
  };
}

export const list = query({
  args: { actionId: v.id('actions'), field: v.string() },
  handler: async (ctx, { actionId, field }): Promise<{ uses: Use<number>[]; people: number }> => {
    const action = await ctx.db.get('actions', actionId);
    if (!action || !limitFieldsOf(action.inputSchema).some(({ name }) => name === field))
      return { uses: [], people: 0 };
    await requireToolRunner(ctx, action.toolId);
    const levels = await levelsWith(ctx, await grantsOn(ctx, action.toolId), await newRoster(ctx));
    const personNumber = numbered();
    const valueNumber = numbered();
    const { uses } = await latestUses(ctx, { action, field, since: 0, count: USES_READ });
    return {
      people: [...levels.values()].filter((held) => held === 'change').length,
      uses: uses.map((use) => ({
        ...use,
        person: personNumber(use.person),
        about: use.about?.map((each) => ({ ...each, value: String(valueNumber(each.value)) })) ?? null,
      })),
    };
  },
});

export const wentAhead = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const tools = await ctx.db
      .query('tools')
      .withIndex('by_owner', (q) => q.eq('ownerId', person._id))
      .take(MAX_TOOLS);
    const rows = await Promise.all(
      tools.map(async (tool) =>
        (await actionsOf(ctx, tool._id)).map(async (action) => ({
          actionId: action._id,
          slug: tool.slug,
          title: action.title,
          lastDay: await lastDayOf(ctx, action, ({ state }) => state === 'ahead'),
        })),
      ),
    );
    return (await Promise.all(rows.flat())).flatMap(({ lastDay, ...row }) =>
      lastDay?.count ? [{ ...row, ...lastDay }] : [],
    );
  },
});
