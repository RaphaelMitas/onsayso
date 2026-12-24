import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { action, env, internalQuery, query } from './_generated/server';
import { covers, levelOn } from './lib/access';
import { checkOf } from './lib/gateway';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { SCRIPTED_AGENT } from './lib/scriptedAgent';
import { requirePerson } from './lib/viewer';

const agent = { name: SCRIPTED_AGENT, verified: false };
const RECENT_CALLS = 50;
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const wish = `Refund ride ${refund.ride}, the dock never locked.`;

async function billing(ctx: QueryCtx) {
  return await ctx.db
    .query('tools')
    .withIndex('by_slug', (q) => q.eq('slug', 'billing'))
    .unique();
}

async function latestScripted(ctx: QueryCtx, personId: Id<'people'>) {
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .order('desc')
    .take(RECENT_CALLS);
  return calls.find((call) => call.agent === SCRIPTED_AGENT) ?? null;
}

async function askedFor(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  const request = await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id))
    .order('desc')
    .first();
  if (!request) return null;
  const decidedBy = await nameOf(ctx, request.decidedBy);
  return { id: request._id, status: request.status, note: request.note ?? null, decidedBy };
}

export const scene = query({
  args: {},
  handler: async (ctx) => {
    if (!env.DEMO_JWKS) return null;
    const person = await requirePerson(ctx);
    const tool = await billing(ctx);
    if (!tool) return null;
    const owner = await ctx.db.get('people', tool.ownerId);
    const call = await latestScripted(ctx, person._id);
    const check = call && (await checkOf(ctx, call._id));
    return {
      wish,
      tool: { slug: tool.slug, name: tool.name },
      owner: { name: owner?.name ?? '', key: owner?.subject ?? '' },
      hasStarted: call !== null,
      isOpen: covers(await levelOn(ctx, person, tool), 'change'),
      request: await askedFor(ctx, person, tool),
      check: check && { id: check._id, status: check.status },
    };
  },
});

export const viewer = internalQuery({
  args: {},
  handler: async (ctx) => (await requirePerson(ctx))._id,
});

export const say = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!env.DEMO_JWKS) refuse('The scripted agent only exists in the demo.');
    const personId = await ctx.runQuery(internal.demoAgent.viewer, {});
    const started = await ctx.runMutation(internal.calls.start, {
      personId,
      agent,
      name: 'billing_create_refund',
      input: JSON.stringify(refund),
    });
    if (started.type !== 'refused') return;
    if (!started.locked) refuse(started.problem);
    await ctx.runMutation(internal.mcpData.ask, {
      personId,
      agent: SCRIPTED_AGENT,
      slug: started.locked.slug,
      level: started.locked.level,
      reason: wish,
    });
  },
});
