import type { Infer } from 'convex/values';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { actionCheck, agentChoice, callStatus, door } from '../schema';
import { covers, levelOn } from './access';
import { maskedInputs } from './mask';
import { readInput } from './input';
import { nameOf } from './present';
import { refuse } from './refuse';
import { countUse } from './usage';

type Door = Infer<typeof door>;
type Status = Infer<typeof callStatus>;
export type Agent = { name: string; verified: boolean };
export type Ending = {
  status: Exclude<Status, 'waiting' | 'running'>;
  problem?: string;
  result?: string;
};

const MINUTE = 60_000;
export const RESULT_KEPT_MS = 15 * MINUTE;
const GIVE_UP_MS = 10 * MINUTE;
const MAX_PROBLEM = 500;
const KNOWN_AGENTS = ['Claude', 'ChatGPT', 'Cursor', 'Codex', 'Copilot', 'Gemini', 'Windsurf', 'Zed'];

export const browser: Agent = { name: 'Browser', verified: true };

function usageLabel(call: Doc<'calls'>) {
  if (call.door === 'browser') return browser.name;
  const known = KNOWN_AGENTS.find((name) => call.agent.toLowerCase().includes(name.toLowerCase()));
  return (call.agentVerified && known) || 'Other agents';
}

function modeOf(check: Infer<typeof actionCheck>, choice: Infer<typeof agentChoice> | undefined) {
  if (choice === 'never') return 'never';
  if (check === 'always') return 'ask';
  return choice ?? check;
}

export async function ruleOn(
  ctx: QueryCtx,
  args: { personId: Id<'people'>; actionId: Id<'actions'>; door: Door },
): Promise<{ allowed: true; mode: 'run' | 'ask' } | { allowed: false; locked: boolean; problem: string }> {
  const no = (problem: string, locked = false) => ({ allowed: false as const, locked, problem });
  const person = await ctx.db.get('people', args.personId);
  const action = await ctx.db.get('actions', args.actionId);
  const tool = action && (await ctx.db.get('tools', action.toolId));
  if (person?.status !== 'active') return no('Your access is paused. Ask an admin.');
  if (!tool) return no('This tool no longer exists.');
  if (tool.status !== 'active') return no(`${tool.name} is not available right now.`);
  if (!action.enabled) return no(`"${action.title}" is turned off.`);
  if (!covers(await levelOn(ctx, person, tool), action.level)) {
    const owner = await nameOf(ctx, tool.ownerId);
    return no(`"${action.title}" in ${tool.name} is locked for ${person.name}. ${owner} decides who can use it.`, true);
  }
  if (args.door === 'browser') return { allowed: true, mode: 'run' };
  const setting = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id).eq('key', action.name))
    .unique();
  const mode = modeOf(action.check, setting?.choice);
  return mode === 'never'
    ? no(`${person.name} turned "${action.title}" off for agents. Only ${person.name} can turn it on again.`)
    : { allowed: true, mode };
}

export async function recordCall(
  ctx: MutationCtx,
  args: {
    personId: Id<'people'>;
    tool: Doc<'tools'>;
    action?: Doc<'actions'>;
    title?: string;
    agent: Agent;
    door: Door;
    input?: string;
    status: Status;
    problem?: string;
  },
) {
  const { tool, action, agent, input } = args;
  return await ctx.db.insert('calls', {
    personId: args.personId,
    toolId: tool._id,
    actionId: action?._id,
    toolName: tool.name,
    actionTitle: action?.title ?? args.title ?? '',
    agent: agent.name,
    agentVerified: agent.verified,
    door: args.door,
    account: tool.account ?? 'none',
    inputs: tool.logInputs && input !== undefined ? maskedInputs(readInput(input)) : undefined,
    status: args.status,
    problem: args.problem,
    finishedAt: args.status === 'waiting' || args.status === 'running' ? undefined : Date.now(),
  });
}

export async function countCall(ctx: MutationCtx, callId: Id<'calls'>) {
  const call = (await ctx.db.get('calls', callId)) ?? refuse('This action is no longer in the record.');
  await countUse(ctx, { toolId: call.toolId, personId: call.personId, through: usageLabel(call) });
}

export async function startCall(ctx: MutationCtx, callId: Id<'calls'>) {
  await ctx.db.patch('calls', callId, { status: 'running' });
  await countCall(ctx, callId);
  await ctx.scheduler.runAfter(GIVE_UP_MS, internal.calls.giveUp, { callId });
}

export async function checkOf(ctx: QueryCtx, callId: Id<'calls'>) {
  return await ctx.db
    .query('checks')
    .withIndex('by_call', (q) => q.eq('callId', callId))
    .unique();
}

export async function jobOf(ctx: QueryCtx, callId: Id<'calls'>) {
  return await ctx.db
    .query('jobs')
    .withIndex('by_call', (q) => q.eq('callId', callId))
    .unique();
}

export async function endCall(ctx: MutationCtx, callId: Id<'calls'>, { status, problem, result }: Ending) {
  const call = await ctx.db.get('calls', callId);
  if (call?.status !== 'waiting' && call?.status !== 'running') return;
  await ctx.db.patch('calls', callId, { status, problem: problem?.slice(0, MAX_PROBLEM), finishedAt: Date.now() });
  const job = await jobOf(ctx, callId);
  if (job) await ctx.db.delete('jobs', job._id);
  const check = await checkOf(ctx, callId);
  if (!check) return;
  const checkStatus = status === 'refused' || status === 'unknown' ? 'failed' : status;
  await ctx.db.patch('checks', check._id, { status: checkStatus, result });
  await ctx.scheduler.runAfter(RESULT_KEPT_MS, internal.checks.forget, { checkId: check._id });
}
