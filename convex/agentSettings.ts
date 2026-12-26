import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import { requirePerson } from './lib/viewer';
import { agentChoice } from './schema';
import { actionsOf } from './tools';

const MAX_CHOICES = 200;

type Place = { personId: Id<'people'>; toolId: Id<'tools'>; key: string };

async function choicesOn(ctx: QueryCtx, { personId, toolId, key }: Place) {
  return await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('toolId', toolId).eq('key', key))
    .take(MAX_CHOICES);
}

export async function letAppRun(ctx: MutationCtx, { app, ...place }: Place & { app: string }) {
  const existing = (await choicesOn(ctx, place)).find(({ agent }) => agent === app);
  if (existing) await ctx.db.patch('agentSettings', existing._id, { choice: 'run' });
  else await ctx.db.insert('agentSettings', { ...place, agent: app, choice: 'run' });
}

export const set = mutation({
  args: { toolId: v.id('tools'), action: v.string(), choice: v.union(agentChoice, v.null()) },
  handler: async (ctx, { toolId, action, choice }) => {
    const person = await requirePerson(ctx);
    const known = (await actionsOf(ctx, toolId)).find((candidate) => candidate.name === action);
    if (!known) refuse('This action no longer exists.');
    if (known.check === 'people') refuse('The owner keeps this for people only.');
    if (choice === 'run' && known.check === 'always') refuse('The owner wants a check every time.');
    const place = { personId: person._id, toolId, key: action };
    for (const { _id } of await choicesOn(ctx, place)) await ctx.db.delete('agentSettings', _id);
    if (choice) await ctx.db.insert('agentSettings', { ...place, choice });
  },
});

async function appName(ctx: QueryCtx, app: string) {
  const keyId = ctx.db.normalizeId('agentKeys', app);
  const key = keyId && (await ctx.db.get('agentKeys', keyId));
  if (key?.revoked) return null;
  return key?.name ?? app;
}

const isForOneApp = (setting: Doc<'agentSettings'>) => setting.agent !== undefined && setting.choice === 'run';

export const apps = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const person = await requirePerson(ctx);
    const settings = await ctx.db
      .query('agentSettings')
      .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', toolId))
      .take(MAX_CHOICES);
    const rows = await Promise.all(
      settings.filter(isForOneApp).map(async ({ _id, key, agent = '' }) => {
        const app = await appName(ctx, agent);
        return app ? { id: _id, action: key, app } : null;
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

export const askAgain = mutation({
  args: { settingId: v.id('agentSettings') },
  handler: async (ctx, { settingId }): Promise<void> => {
    const person = await requirePerson(ctx);
    const setting = await ctx.db.get('agentSettings', settingId);
    if (setting?.personId === person._id) await ctx.db.delete('agentSettings', settingId);
  },
});
