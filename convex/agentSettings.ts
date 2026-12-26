import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { appOf } from './lib/agentChoice';
import { reached } from './lib/counts';
import type { Agent } from './lib/gateway';
import { refuse } from './lib/refuse';
import { log, requirePerson } from './lib/viewer';
import { agentChoice } from './schema';
import { actionsOf } from './tools';

const MAX_CHOICES = 200;
const MAX_COUNTED = 5000;

type Place = { personId: Id<'people'>; toolId: Id<'tools'>; key: string };

async function choicesOn(ctx: QueryCtx, { personId, toolId, key }: Place) {
  return await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('toolId', toolId).eq('key', key))
    .take(MAX_CHOICES);
}

const ASKED = 'had to ask first';
const GOES_AHEAD = 'may do this without asking';
const WENT_AHEAD = 'did this without asking';
const ASKS = 'must ask first again';

async function logChoice(
  ctx: MutationCtx,
  { personId, action, who, words }: { personId: Id<'people'>; action: Doc<'actions'>; who: string; words: string[] },
) {
  const tool = await ctx.db.get('tools', action.toolId);
  const detail = `“${action.title}” in ${tool?.name}: ${who} ${words.join(', now ')}`;
  await log(ctx, { kind: 'person.changed', actorId: personId, personId, detail });
}

export async function letAppRun(
  ctx: MutationCtx,
  { personId, action, agent }: { personId: Id<'people'>; action: Doc<'actions'>; agent: Agent },
) {
  const place = { personId, toolId: action.toolId, key: action.name };
  const app = appOf(agent);
  const existing = (await choicesOn(ctx, place)).find((each) => each.agent === app);
  if (existing) await ctx.db.delete('agentSettings', existing._id);
  await ctx.db.insert('agentSettings', { ...place, agent: app, choice: 'run' });
  await logChoice(ctx, { personId, action, who: agent.name, words: [ASKED, GOES_AHEAD] });
}

export async function switchedOff(ctx: QueryCtx, action: Doc<'actions'>, able: ReadonlySet<Id<'people'>>) {
  const settings = await ctx.db
    .query('agentSettings')
    .withIndex('by_action', (q) => q.eq('toolId', action.toolId).eq('key', action.name).eq('choice', 'run'))
    .take(MAX_COUNTED);
  const people = new Set(settings.map(({ personId }) => personId).filter((id) => able.has(id)));
  return action.check === 'ask' ? reached(people.size, able.size) : null;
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
    const existing = await choicesOn(ctx, place);
    const wentAhead = existing.some((each) => each.choice === 'run');
    for (const { _id } of existing) await ctx.db.delete('agentSettings', _id);
    if (choice) await ctx.db.insert('agentSettings', { ...place, choice });
    const goesAhead = choice === 'run';
    if (known.check !== 'ask' || !(goesAhead || wentAhead)) return;
    const words = goesAhead ? [ASKED, GOES_AHEAD] : [WENT_AHEAD, ASKS];
    await logChoice(ctx, { personId: person._id, action: known, who: 'AI apps', words });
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
    if (setting?.personId !== person._id) return;
    await ctx.db.delete('agentSettings', settingId);
    const action = (await actionsOf(ctx, setting.toolId)).find(({ name }) => name === setting.key);
    const who = setting.agent && (await appName(ctx, setting.agent));
    if (action && who) await logChoice(ctx, { personId: person._id, action, who, words: [WENT_AHEAD, ASKS] });
  },
});
