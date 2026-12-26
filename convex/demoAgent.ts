import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, internalQuery, query } from './_generated/server';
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
import { waitForAnswer } from './lib/waitForAnswer';
import type { Progress } from './mcpData';
import { requestProgress } from './mcpData';
import { openRequest } from './requests';
import { recordsOf, refundsOf } from './samples';
import { latestRequest, toolCalled } from './tools';

const agent = { name: SCRIPTED_AGENT, verified: false };
const REFUND_ACTION = 'billing_create_refund';
const RECENT_CALLS = 50;
const WAIT_MS = 5 * 60_000;
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const why = 'The dock never locked on this ride.';
const input = JSON.stringify(refund);
const wish = `Refund ride ${refund.ride}, the dock never locked.`;

async function latestScripted(ctx: QueryCtx, personId: Id<'people'>) {
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .order('desc')
    .take(RECENT_CALLS);
  return calls.find((call) => call.agent === SCRIPTED_AGENT) ?? null;
}

async function isLatest(ctx: QueryCtx, personId: Id<'people'>, callId: Id<'calls'>) {
  return (await latestScripted(ctx, personId))?._id === callId;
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

export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<Started> => {
    const person = await requirePerson(ctx);
    const tool = (await toolCalled(ctx, 'billing')) ?? refuse('The demo company has no "billing".');
    if ((await connectedSince(ctx, person._id, agent)) === null) {
      await ctx.db.insert('agentsSeen', {
        personId: person._id,
        agent: agent.name,
        verified: false,
        lastUsedAt: Date.now(),
      });
    }
    const started = await tryRefund(ctx, person, tool);
    if (started.type !== 'refused' || !started.locked) return started;
    const { level } = started.locked;
    const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
    const attempt = tried && { action: tried.action, input, agent };
    const requestId = await openRequest(ctx, { person, tool, level, reason: wish, agent: SCRIPTED_AGENT, attempt });
    const refused = await latestScripted(ctx, person._id);
    if (refused) {
      const waiting = { personId: person._id, requestId, refusedId: refused._id };
      await ctx.scheduler.runAfter(0, internal.demoAgent.waitAndGoOn, waiting);
    }
    return started;
  },
});

export const answer = internalQuery({
  args: { personId: v.id('people'), requestId: v.id('requests'), refusedId: v.id('calls') },
  handler: async (ctx, { personId, requestId, refusedId }): Promise<Progress> => {
    const request = await ctx.db.get('requests', requestId);
    if (!request || !(await isLatest(ctx, personId, refusedId))) return { type: 'missing' };
    return await requestProgress(ctx, request);
  },
});

export const goOn = internalMutation({
  args: { personId: v.id('people'), refusedId: v.id('calls') },
  handler: async (ctx, { personId, refusedId }): Promise<Started | null> => {
    const person = await ctx.db.get('people', personId);
    const tool = await toolCalled(ctx, 'billing');
    if (!person || !tool || !(await mayRefund(ctx, person, tool))) return null;
    return (await isLatest(ctx, personId, refusedId)) ? await tryRefund(ctx, person, tool) : null;
  },
});

export const waitAndGoOn = internalAction({
  args: { personId: v.id('people'), requestId: v.id('requests'), refusedId: v.id('calls') },
  handler: async (ctx, waiting): Promise<void> => {
    const progress = await waitForAnswer(() => ctx.runQuery(internal.demoAgent.answer, waiting), WAIT_MS);
    if (progress.type !== 'decided' || !progress.ok) return;
    const { personId, refusedId } = waiting;
    const started = await ctx.runMutation(internal.demoAgent.goOn, { personId, refusedId });
    if (started?.type === 'run') await carryOut(ctx, started.run);
  },
});

export const say = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!env.DEMO_JWKS) refuse('The demo assistant only exists in the demo.');
    const started = await ctx.runMutation(internal.demoAgent.begin, {});
    if (started.type === 'run') await carryOut(ctx, started.run);
    if (started.type === 'refused' && !started.locked) refuse(started.problem);
  },
});
