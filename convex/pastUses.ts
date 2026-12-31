import { v } from 'convex/values';
import { query } from './_generated/server';
import { covers, grantsOn, levelsWith, newRoster } from './lib/access';
import type { Use } from './lib/limitRule';
import { limitFieldsOf } from './lib/limitRule';
import { lastDayOf, pastUses } from './lib/ownerLimit';
import { requirePerson, requireToolRunner } from './lib/viewer';
import { actionsOf, MAX_TOOLS } from './tools';

export const list = query({
  args: { actionId: v.id('actions'), field: v.string() },
  handler: async (ctx, { actionId, field }): Promise<{ uses: Use<number>[]; people: number; isTooMany: boolean }> => {
    const action = await ctx.db.get('actions', actionId);
    if (!action || !limitFieldsOf(action.inputSchema).some(({ name }) => name === field))
      return { uses: [], people: 0, isTooMany: false };
    await requireToolRunner(ctx, action.toolId);
    const levels = await levelsWith(ctx, await grantsOn(ctx, action.toolId), await newRoster(ctx));
    const found = await pastUses(ctx, action, field);
    const uses = found ?? [];
    const people = [...new Set(uses.map(({ person }) => person))];
    const values = [...new Set(uses.flatMap(({ about }) => about?.map(({ value }) => value) ?? []))];
    return {
      people: [...levels.values()].filter((held) => covers(held, action.level)).length,
      uses: uses.map((use) => ({
        ...use,
        person: people.indexOf(use.person),
        about: use.about?.map((each) => ({ ...each, value: String(values.indexOf(each.value)) })) ?? null,
      })),
      isTooMany: found === null,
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
    const rows = [];
    for (const { _id, slug } of tools) {
      for (const action of await actionsOf(ctx, _id)) {
        const lastDay = await lastDayOf(ctx, action);
        if (lastDay) rows.push({ actionId: action._id, slug, title: action.title, ...lastDay });
      }
    }
    return rows;
  },
});
