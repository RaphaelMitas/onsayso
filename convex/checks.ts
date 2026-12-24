import { v } from 'convex/values';
import type { Infer } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { saveChoice } from './agentSettings';
import type { Agent } from './lib/gateway';
import { endCall, recordCall, ruleOn, startCall } from './lib/gateway';
import { factsOf, fillLabel, inputProblem, readInput } from './lib/input';
import { refuse } from './lib/refuse';
import { requirePerson } from './lib/viewer';
import schema from './schema';

export type CheckStatus = Infer<typeof schema.tables.checks.validator>['status'];

type CheckCard = {
  id: Id<'checks'>;
  status: CheckStatus;
  tool: { id: Id<'tools'>; slug: string; name: string };
  title: string;
  confirmLabel: string;
  facts: { label: string; value: string }[];
  agent: string;
  problem: string | null;
  canRemember: boolean;
  createdAt: number;
  expiresAt: number;
};

const CHECK_MS = 15 * 60_000;
const MAX_WAITING = 20;
const GONE = 'This check no longer exists.';

const labelOf = (action: Doc<'actions'>, input: string) =>
  action.confirmLabel ? fillLabel(action.confirmLabel, readInput(input)) : action.title;

async function waitingChecks(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('checks')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('status', 'waiting'))
    .order('desc')
    .take(MAX_WAITING);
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
  },
) {
  const { personId, action, input } = args;
  const confirmLabel = labelOf(action, input);
  const waiting = await waitingChecks(ctx, personId);
  const same = waiting.find((check) => check.actionId === action._id && check.input === input);
  if (same) return { checkId: same._id, confirmLabel };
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
  return { checkId, confirmLabel };
}

async function checkCard(ctx: QueryCtx, check: Doc<'checks'>): Promise<CheckCard | null> {
  const call = await ctx.db.get('calls', check.callId);
  const action = await ctx.db.get('actions', check.actionId);
  const tool = action && (await ctx.db.get('tools', action.toolId));
  if (!call || !tool) return null;
  return {
    id: check._id,
    status: check.status,
    tool: { id: tool._id, slug: tool.slug, name: tool.name },
    title: action.title,
    confirmLabel: check.input === undefined ? action.title : labelOf(action, check.input),
    facts: check.input === undefined ? [] : factsOf(action.inputSchema, readInput(check.input)),
    agent: call.agent,
    problem: call.problem ?? null,
    canRemember: action.check !== 'always',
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

export const decide = mutation({
  args: { checkId: v.id('checks'), go: v.boolean(), remember: v.boolean() },
  handler: async (ctx, { checkId, go, remember }): Promise<void> => {
    const person = await requirePerson(ctx);
    const check = await ctx.db.get('checks', checkId);
    if (check?.personId !== person._id) refuse(GONE);
    const action = (await ctx.db.get('actions', check.actionId)) ?? refuse(GONE);
    if (check.status === 'expired' || (check.status === 'waiting' && check.expiresAt <= Date.now())) {
      refuse('This took longer than 15 minutes. Ask your agent to try again.');
    }
    if (check.status !== 'waiting' || check.input === undefined) refuse('You already decided this.');
    if (!go) return await endCall(ctx, check.callId, { status: 'stopped' });
    if (remember && action.check === 'always') refuse('The owner wants a check every time.');

    const rule = await ruleOn(ctx, { personId: person._id, actionId: action._id, door: 'agent' });
    if (!rule.allowed) return await endCall(ctx, check.callId, { status: 'refused', problem: rule.problem });
    const problem = inputProblem(action.inputSchema, check.input);
    if (problem) return await endCall(ctx, check.callId, { status: 'failed', problem });

    if (remember) {
      await saveChoice(ctx, { personId: person._id, toolId: action.toolId, key: action.name, choice: 'run' });
    }
    await ctx.db.patch('checks', checkId, { status: 'running' });
    await startCall(ctx, check.callId);
    await ctx.scheduler.runAfter(0, internal.calls.runApproved, { callId: check.callId });
  },
});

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

export const pickUp = internalMutation({
  args: { personId: v.id('people'), checkId: v.id('checks') },
  handler: async (ctx, { personId, checkId }) => {
    const check = await ctx.db.get('checks', checkId);
    if (check?.personId !== personId || check.result === undefined) return null;
    await ctx.db.patch('checks', checkId, { result: undefined });
    return check.result;
  },
});
