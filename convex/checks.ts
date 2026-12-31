import { v } from 'convex/values';
import type { Infer } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { letAppRun } from './agentSettings';
import { UNKNOWN_AGENT } from './lib/agentChoice';
import type { Agent } from './lib/gateway';
import { agentOf, endCall, recordCall, ruleOn, startCall } from './lib/gateway';
import { appLink } from './lib/links';
import { factsOf, inputProblem, labelOf, readInput } from './lib/input';
import { exactInput, openPass } from './lib/passes';
import { limits } from './lib/limits';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { reasonsOf } from './lib/requestFacts';
import { ring } from './lib/ring';
import { requirePerson } from './lib/viewer';
import schema from './schema';

export type CheckStatus = Infer<typeof schema.tables.checks.validator>['status'];

type CheckCard = {
  id: Id<'checks'>;
  status: CheckStatus;
  tool: { id: Id<'tools'>; slug: string; name: string };
  title: string;
  confirmLabel: string;
  yesLabel: string;
  facts: { label: string; value: string }[];
  agent: string;
  why: string | null;
  allowed: { by: string; label: string | null; reason: string } | null;
  problem: string | null;
  canRemember: boolean;
  createdAt: number;
  expiresAt: number;
};

const CHECK_MS = 15 * 60_000;
const TOGETHER_MS = 2 * 60_000;
const MAX_WAITING = 20;
const GONE = 'This check no longer exists.';

export async function waitingChecks(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('checks')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('status', 'waiting'))
    .order('desc')
    .take(MAX_WAITING);
}

export async function messageFor(
  ctx: QueryCtx,
  { _id, personId }: Pick<Doc<'checks'>, '_id' | 'personId'>,
  label: string,
) {
  const { length } = await waitingChecks(ctx, personId);
  return length > 1
    ? `${length} changes need your OK: ${appLink('/checks')}`
    : `${label} needs your OK: ${appLink(`/checks/${_id}`)}`;
}

async function ringFor(
  ctx: MutationCtx,
  { check, words, agent, others }: { check: Doc<'checks'>; words: string; agent: Agent; others: Doc<'checks'>[] },
) {
  const person = await ctx.db.get('people', check.personId);
  const cameWithOthers = others.some(({ _creationTime }) => check._creationTime - _creationTime < TOGETHER_MS);
  if (!person || cameWithOthers || !(await limits.limit(ctx, 'checkRings', { key: person._id })).ok) return;
  await ring(ctx, [person], {
    quiet: { title: 'An AI app needs your OK', text: 'Nothing happens before you say yes.' },
    full: { title: `${agent.name} needs your OK`, text: words },
    path: `/checks/${check._id}`,
    lastsMs: CHECK_MS,
  });
}

export async function openCheck(
  ctx: MutationCtx,
  args: {
    personId: Id<'people'>;
    tool: Doc<'tools'>;
    action: Doc<'actions'>;
    agent: Agent;
    door: 'agent';
    input: string;
    why?: string;
  },
) {
  const { personId, tool, action, input } = args;
  const exact = exactInput(input);
  const confirmLabel = labelOf(action, readInput(input));
  const waiting = await waitingChecks(ctx, personId);
  const same = waiting.find((check) => check.actionId === action._id && exactInput(check.input ?? '{}') === exact);
  if (same) return { checkId: same._id, confirmLabel, message: await messageFor(ctx, same, confirmLabel) };
  if (waiting.length === MAX_WAITING) refuse('Too many actions are waiting for an OK. Decide those first.');
  const callId = await recordCall(ctx, { ...args, status: 'waiting' });
  const expiresAt = Date.now() + CHECK_MS;
  const checkId = await ctx.db.insert('checks', {
    callId,
    personId,
    actionId: action._id,
    input,
    status: 'waiting',
    expiresAt,
  });
  await ctx.scheduler.runAt(expiresAt, internal.checks.expire, { checkId });
  const check = await ctx.db.get('checks', checkId);
  const words = tool.logInputs ? confirmLabel : `${action.title} in ${tool.name}`;
  if (check) await ringFor(ctx, { check, words, agent: args.agent, others: waiting });
  return { checkId, confirmLabel, message: await messageFor(ctx, { _id: checkId, personId }, confirmLabel) };
}

async function allowedOnce(ctx: QueryCtx, { personId, actionId, input, status }: Doc<'checks'>, call: Doc<'calls'>) {
  const callId = status === 'waiting' ? undefined : call._id;
  const pass = await openPass(ctx, { personId, actionId, input, callId, agent: agentOf(call) });
  const request = pass && (await ctx.db.get('requests', pass.requestId));
  if (!request) return null;
  return {
    by: (await nameOf(ctx, request.decidedBy)) ?? 'The owner',
    label: request.attempt?.label ?? (pass.usedAt === undefined ? pass.label : null),
    reason: reasonsOf(request)[0].reason,
  };
}

async function checkCard(ctx: QueryCtx, check: Doc<'checks'>): Promise<CheckCard | null> {
  const call = await ctx.db.get('calls', check.callId);
  const action = await ctx.db.get('actions', check.actionId);
  const tool = action && (await ctx.db.get('tools', action.toolId));
  if (!call || !tool) return null;
  const label = check.input === undefined ? (call.label ?? action.title) : labelOf(action, readInput(check.input));
  return {
    id: check._id,
    status: check.status,
    tool: { id: tool._id, slug: tool.slug, name: tool.name },
    title: action.title,
    confirmLabel: label,
    yesLabel: action.confirmLabel ? label : action.title,
    facts: check.input === undefined ? [] : factsOf(action.inputSchema, readInput(check.input)),
    agent: call.agent,
    why: call.why ?? null,
    allowed: await allowedOnce(ctx, check, call),
    problem: call.problem ?? null,
    canRemember: action.check !== 'always' && call.agent !== UNKNOWN_AGENT,
    createdAt: check._creationTime,
    expiresAt: check.expiresAt,
  };
}

export const waiting = query({
  args: {},
  handler: async (ctx): Promise<CheckCard[]> => {
    const person = await requirePerson(ctx);
    const cards = await Promise.all((await waitingChecks(ctx, person._id)).map((check) => checkCard(ctx, check)));
    return cards.filter((card) => card !== null);
  },
});

export const get = query({
  args: { checkId: v.string() },
  handler: async (ctx, args): Promise<CheckCard | null> => {
    const person = await requirePerson(ctx);
    const checkId = ctx.db.normalizeId('checks', args.checkId);
    const check = checkId && (await ctx.db.get('checks', checkId));
    return check?.personId === person._id ? await checkCard(ctx, check) : null;
  },
});

const hasRunOut = ({ status, expiresAt }: Doc<'checks'>) =>
  status === 'expired' || (status === 'waiting' && expiresAt <= Date.now());

export const decide = mutation({
  args: { checkId: v.id('checks'), go: v.boolean(), remember: v.boolean() },
  handler: async (ctx, { checkId, go, remember }): Promise<void> => {
    const person = await requirePerson(ctx);
    const check = await ctx.db.get('checks', checkId);
    if (check?.personId !== person._id) refuse(GONE);
    if (hasRunOut(check)) refuse('This took longer than 15 minutes. Ask your AI app to try again.');
    if (check.status !== 'waiting' || check.input === undefined) refuse('You already decided this.');
    if (!go) return await endCall(ctx, check.callId, { status: 'stopped' });
    if (remember) await assertCanRemember(ctx, check);
    if ((await goAhead(ctx, check)) && remember) await rememberFor(ctx, check);
  },
});

export const decideAll = mutation({
  args: { checkIds: v.array(v.id('checks')) },
  handler: async (ctx, { checkIds }): Promise<void> => {
    const person = await requirePerson(ctx);
    for (const checkId of new Set(checkIds)) {
      const check = await ctx.db.get('checks', checkId);
      if (check?.personId === person._id && check.status === 'waiting' && !hasRunOut(check)) await goAhead(ctx, check);
    }
  },
});

async function askedBy(ctx: QueryCtx, { actionId, callId }: Doc<'checks'>) {
  const action = (await ctx.db.get('actions', actionId)) ?? refuse(GONE);
  const call = (await ctx.db.get('calls', callId)) ?? refuse(GONE);
  return { action, call };
}

async function assertCanRemember(ctx: QueryCtx, check: Doc<'checks'>) {
  const { action, call } = await askedBy(ctx, check);
  if (action.check === 'always') refuse('The owner wants a check every time.');
  if (call.agent === UNKNOWN_AGENT) refuse('This app did not say who it is, so it has to ask every time.');
}

async function rememberFor(ctx: MutationCtx, check: Doc<'checks'>) {
  const { action, call } = await askedBy(ctx, check);
  await letAppRun(ctx, { personId: check.personId, action, agent: agentOf(call) });
}

async function goAhead(ctx: MutationCtx, check: Doc<'checks'>): Promise<boolean> {
  const { _id, callId, personId, actionId, input = '{}' } = check;
  const { action, call } = await askedBy(ctx, check);
  await ctx.db.patch('calls', callId, { confirmedAt: Date.now() });
  const rule = await ruleOn(ctx, { personId, actionId, door: 'agent', agent: agentOf(call), input });
  const problem = rule.allowed ? inputProblem(action.inputSchema, input) : rule.problem;
  if (problem) {
    await endCall(ctx, callId, { status: rule.allowed ? 'failed' : 'refused', problem });
    return false;
  }
  await ctx.db.patch('checks', _id, { status: 'running' });
  await startCall(ctx, callId, rule.allowed && rule.passId ? { passId: rule.passId, input } : null);
  await ctx.scheduler.runAfter(0, internal.calls.runApproved, { callId });
  return true;
}

export const expire = internalMutation({
  args: { checkId: v.id('checks') },
  handler: async (ctx, { checkId }) => {
    const check = await ctx.db.get('checks', checkId);
    if (check?.status === 'waiting') {
      await endCall(ctx, check.callId, { status: 'expired', problem: 'Nobody decided within 15 minutes.' });
    }
  },
});

export const forget = internalMutation({
  args: { checkId: v.id('checks') },
  handler: async (ctx, { checkId }) => {
    if (await ctx.db.get('checks', checkId)) {
      await ctx.db.patch('checks', checkId, { input: undefined, result: undefined });
    }
  },
});
