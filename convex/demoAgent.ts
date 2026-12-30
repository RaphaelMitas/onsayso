import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, query } from './_generated/server';
import type { Run, Started } from './calls';
import { carryOut, startAction } from './calls';
import { covers, levelOn } from './lib/access';
import { connectedSince } from './lib/connectedApps';
import { checkOf } from './lib/gateway';
import { labelOf, readInput } from './lib/input';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { exactInput, openPass } from './lib/passes';
import { SCRIPTED_AGENT } from './lib/scriptedAgent';
import { findAction } from './lib/toolNames';
import { requirePerson, requireToolRunner } from './lib/viewer';
import { openRequest } from './requests';
import { recordsOf, refundsOf } from './samples';
import { latestRequest, toolCalled } from './tools';

const agent = { name: SCRIPTED_AGENT, verified: false };
const REFUND_ACTION = 'billing_create_refund';
const RECENT_CALLS = 50;
const LIMIT_PERSON = 'greta';
type Refund = { ride: string; why: string; input: string };
const refundOf = (ride: string, rider: string, amount: string, why: string): Refund => ({
  ride,
  why,
  input: JSON.stringify({ ride, rider, amount }),
});
const refund = refundOf('88213', 'Jule Peters', '14.20', 'The dock never locked on this ride.');
const limitTries = [
  refundOf('88164', 'Nora Blum', '12.50', 'The bike had a flat tyre after five minutes.'),
  refundOf('88121', 'Theo Marten', '120.00', 'The group ride was cancelled, so the deposit goes back.'),
];
const tries = [refund, ...limitTries];
const wish = `Refund ride ${refund.ride}, the dock never locked.`;

async function latestScripted(ctx: QueryCtx, personId: Id<'people'>) {
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .order('desc')
    .take(RECENT_CALLS);
  return calls.find((call) => call.agent === SCRIPTED_AGENT) ?? null;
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
      refundAction: REFUND_ACTION,
      owner: { name: owner?.name ?? '', key: owner?.subject ?? '' },
      hasStarted: call !== null,
      isOpen: covers(await levelOn(ctx, person, tool), 'change'),
      isAllowed: await mayRefund(ctx, person, tool),
      request: await askedFor(ctx, person, tool),
      check: check && { id: check._id, status: check.status },
    };
  },
});

async function mayRefund(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>, { input } = refund) {
  if (covers(await levelOn(ctx, person, tool), 'change')) return true;
  const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
  return (
    tried !== undefined &&
    (await openPass(ctx, { personId: person._id, actionId: tried.action._id, agent, input })) !== null
  );
}

async function tryRefund(ctx: MutationCtx, person: Doc<'people'>, tool: Doc<'tools'>, wanted = refund) {
  if (await mayRefund(ctx, person, tool, wanted)) {
    for (const { _id } of refundsOf(await recordsOf(ctx, tool.slug), wanted.ride)) {
      await ctx.db.delete('sampleRecords', _id);
    }
  }
  const explained = JSON.stringify({ ...readInput(wanted.input), why: wanted.why });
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

async function askOwner(ctx: MutationCtx, person: Doc<'people'>, tool: Doc<'tools'>, wanted: Refund, reason: string) {
  const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
  const attempt = tried && { action: tried.action, input: wanted.input, agent };
  return await openRequest(ctx, { person, tool, level: 'change', reason, agent: SCRIPTED_AGENT, attempt });
}

export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<Started> => {
    const person = await requirePerson(ctx);
    const tool = (await toolCalled(ctx, 'billing')) ?? refuse('The demo company has no "billing".');
    await connect(ctx, person);
    const started = await tryRefund(ctx, person, tool);
    if (started.type !== 'refused' || !started.locked) return started;
    await askOwner(ctx, person, tool, refund, wish);
    return started;
  },
});

type LimitTry = { label: string; ending: 'ahead' | 'yours' | 'refused'; requestId?: Id<'requests'>; run?: Run };

export const beginLimitTries = internalMutation({
  args: {},
  handler: async (ctx): Promise<LimitTry[]> => {
    const tool = (await toolCalled(ctx, 'billing')) ?? refuse('The demo company has no "billing".');
    await requireToolRunner(ctx, tool._id);
    const person = await ctx.db
      .query('people')
      .withIndex('by_subject', (q) => q.eq('subject', LIMIT_PERSON))
      .unique();
    if (!person) refuse(`The demo company has no "${LIMIT_PERSON}".`);
    await connect(ctx, person);
    const endings: LimitTry[] = [];
    for (const wanted of limitTries) {
      const started = await tryRefund(ctx, person, tool, wanted);
      const tried = await findAction(ctx, { person, agent }, REFUND_ACTION);
      const label = tried ? labelOf(tried.action, readInput(wanted.input)) : wish;
      if (started.type === 'run') endings.push({ label, ending: 'ahead', run: started.run });
      else if (started.type === 'refused' && started.locked) {
        const requestId = await askOwner(ctx, person, tool, wanted, wanted.why);
        endings.push({ label, ending: 'yours', requestId });
      } else endings.push({ label, ending: 'refused' });
    }
    return endings;
  },
});

export const tryLimit = action({
  args: {},
  handler: async (ctx): Promise<Omit<LimitTry, 'run'>[]> => {
    if (!env.DEMO_JWKS) refuse('The demo assistant only exists in the demo.');
    const endings = await ctx.runMutation(internal.demoAgent.beginLimitTries, {});
    for (const { run } of endings) if (run) await carryOut(ctx, run);
    return endings.map(({ label, ending, requestId }) => ({ label, ending, requestId }));
  },
});

export const tryAgain = internalMutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }): Promise<Started | null> => {
    const request = await ctx.db.get('requests', requestId);
    const person = request && (await ctx.db.get('people', request.personId));
    const tool = await toolCalled(ctx, 'billing');
    const asked = request?.attempt?.input;
    const wanted = asked ? tries.find((each) => exactInput(each.input) === asked) : refund;
    if (!person || request.toolId !== tool?._id || !wanted) return null;
    if (!(await mayRefund(ctx, person, tool, wanted))) return null;
    const isStillRefused = (await latestScripted(ctx, person._id))?.status === 'refused';
    return isStillRefused ? await tryRefund(ctx, person, tool, wanted) : null;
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
    if (!env.DEMO_JWKS) refuse('The demo assistant only exists in the demo.');
    const started = await ctx.runMutation(internal.demoAgent.begin, {});
    if (started.type === 'run') await carryOut(ctx, started.run);
    if (started.type === 'refused' && !started.locked) refuse(started.problem);
  },
});
