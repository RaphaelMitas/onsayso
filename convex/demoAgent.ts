import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, mutation, query } from './_generated/server';
import type { Started } from './calls';
import { carryOut, startAction } from './calls';
import { covers, levelOn } from './lib/access';
import { connectedSince } from './lib/connectedApps';
import { checkOf } from './lib/gateway';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { openPass } from './lib/passes';
import { SCRIPTED_AGENT } from './lib/scriptedAgent';
import { findAction } from './lib/toolNames';
import { requirePerson } from './lib/viewer';
import { openRequest } from './requests';
import { recordsOf, refundsOf } from './samples';
import { latestRequest, toolCalled } from './tools';

const agent = { name: SCRIPTED_AGENT, verified: false };
const REFUND_ACTION = 'billing_create_refund';
const ONLY_IN_DEMO = 'The demo assistant only exists in the demo.';
const RECENT_CALLS = 50;
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const why = 'The dock never locked on this ride.';
const input = JSON.stringify(refund);
const wish = `Refund ride ${refund.ride}, the dock never locked.`;

async function latestScripted(ctx: QueryCtx, personId: Id<'people'>, tool: Doc<'tools'>) {
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .order('desc')
    .take(RECENT_CALLS);
  return calls.find((call) => call.agent === SCRIPTED_AGENT && call.toolId === tool._id) ?? null;
}

async function askedFor(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  const request = await latestRequest(ctx, person._id, tool._id);
  if (!request) return null;
  const decidedBy = await nameOf(ctx, request.decidedBy);
  return {
    id: request._id,
    status: request.status,
    note: request.note ?? null,
    decidedBy,
    agent: request.agent ?? null,
  };
}

export const scene = query({
  args: {},
  handler: async (ctx) => {
    if (!env.DEMO_JWKS) return null;
    const person = await requirePerson(ctx);
    const tool = await toolCalled(ctx, 'billing');
    if (!tool) return null;
    const owner = await ctx.db.get('people', tool.ownerId);
    const call = await latestScripted(ctx, person._id, tool);
    const check = call && (await checkOf(ctx, call._id));
    return {
      wish,
      tool: { slug: tool.slug, name: tool.name },
      owner: { name: owner?.name ?? '', key: owner?.subject ?? '' },
      hasStarted: call !== null,
      isOpen: covers(await levelOn(ctx, person, tool), 'change'),
      isAllowed: await mayRefund(ctx, person, tool),
      request: await askedFor(ctx, person, tool),
      check: check && { id: check._id, status: check.status },
    };
  },
});

async function mayRefund(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (covers(await levelOn(ctx, person, tool), 'change')) return true;
  const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
  return (
    tried !== undefined &&
    (await openPass(ctx, { personId: person._id, actionId: tried.action._id, agent, input })) !== null
  );
}

async function tryRefund(ctx: MutationCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (await mayRefund(ctx, person, tool)) {
    for (const { _id } of refundsOf(await recordsOf(ctx, tool.slug), refund.ride)) {
      await ctx.db.delete('sampleRecords', _id);
    }
  }
  const explained = JSON.stringify({ ...refund, why });
  return await startAction(ctx, { personId: person._id, agent, name: REFUND_ACTION, input: explained });
}

async function connect(ctx: MutationCtx, person: Doc<'people'>) {
  if ((await connectedSince(ctx, person._id, agent)) !== null) return;
  await ctx.db.insert('agentsSeen', {
    personId: person._id,
    agent: agent.name,
    verified: false,
    lastUsedAt: Date.now(),
  });
}

export const changeCell = mutation({
  args: {
    slug: v.string(),
    input: v.object({ row: v.string(), column: v.string(), old_value: v.string(), new_value: v.string() }),
  },
  handler: async (ctx, { slug, input: cell }): Promise<Id<'checks'>> => {
    if (!env.DEMO_JWKS) refuse(ONLY_IN_DEMO);
    const person = await requirePerson(ctx);
    await connect(ctx, person);
    const change = { personId: person._id, agent, name: `${slug}_change_cell`, input: JSON.stringify(cell) };
    const started = await startAction(ctx, change);
    if (started.type === 'ask') return started.checkId;
    refuse(started.type === 'refused' ? started.problem : 'This table no longer asks before a change.');
  },
});

export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<Started> => {
    const person = await requirePerson(ctx);
    const tool = (await toolCalled(ctx, 'billing')) ?? refuse('The demo company has no "billing".');
    await connect(ctx, person);
    const started = await tryRefund(ctx, person, tool);
    if (started.type !== 'refused' || !started.locked) return started;
    const { level } = started.locked;
    const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
    const attempt = tried && { action: tried.action, input, agent };
    await openRequest(ctx, { person, tool, level, reason: wish, agent: SCRIPTED_AGENT, attempt });
    return started;
  },
});

export const tryAgain = internalMutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }): Promise<Started | null> => {
    const request = await ctx.db.get('requests', requestId);
    const person = request && (await ctx.db.get('people', request.personId));
    const tool = await toolCalled(ctx, 'billing');
    if (!person || request.toolId !== tool?._id || !(await mayRefund(ctx, person, tool))) return null;
    const isStillRefused = (await latestScripted(ctx, person._id, tool))?.status === 'refused';
    return isStillRefused ? await tryRefund(ctx, person, tool) : null;
  },
});

export const carryOn = internalAction({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }): Promise<void> => {
    if (!env.DEMO_JWKS) return;
    const started = await ctx.runMutation(internal.demoAgent.tryAgain, { requestId });
    if (started?.type === 'run') await carryOut(ctx, started.run);
  },
});

export const say = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!env.DEMO_JWKS) refuse(ONLY_IN_DEMO);
    const started = await ctx.runMutation(internal.demoAgent.begin, {});
    if (started.type === 'run') await carryOut(ctx, started.run);
    if (started.type === 'refused' && !started.locked) refuse(started.problem);
  },
});
