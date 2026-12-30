import { v } from 'convex/values';
import { query } from './_generated/server';
import type { Use } from './lib/limitRule';
import { limitFieldsOf } from './lib/limitRule';
import { latestUses } from './lib/ownerLimit';
import { requireToolRunner } from './lib/viewer';

const MAX_USES = 100;

function numbered() {
  const seen: unknown[] = [];
  return (value: unknown) => {
    if (!seen.includes(value)) seen.push(value);
    return seen.indexOf(value);
  };
}

export const list = query({
  args: { actionId: v.id('actions'), field: v.string() },
  handler: async (ctx, { actionId, field }): Promise<Use<number>[]> => {
    const action = await ctx.db.get('actions', actionId);
    if (!action || !limitFieldsOf(action.inputSchema).some(({ name }) => name === field)) return [];
    await requireToolRunner(ctx, action.toolId);
    const personNumber = numbered();
    const valueNumber = numbered();
    const uses = await latestUses(ctx, { action, field, since: 0, count: MAX_USES });
    return uses.map(({ at, person, amount, about }) => ({
      at,
      amount,
      person: personNumber(person),
      about: about?.map((each) => ({ ...each, value: String(valueNumber(each.value)) })) ?? null,
    }));
  },
});
