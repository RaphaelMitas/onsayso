import type { Infer } from 'convex/values';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { isSamePlace, waitingChecks } from '../checks';
import type { agent, callStatus, door } from '../schema';
import { accessOf, covers, levelIn, ruleFor } from './access';
import { choiceFor } from './agentChoice';
import { countEnding, countPerson } from './counts';
import { connectedSince } from './connectedApps';
import { inputProblem, labelOf, readInput } from './input';
import { appLink } from './links';
import { closeUndecided, waitingOf } from './openAccess';
import { beyondLimit, countedFor, sameKey } from './ownerLimit';
import { keptText, maskedInput, maskedText } from './mask';
import { endPass, hasGaps, livePassesOf, openPass, passOnTheWay } from './passes';
import { pausedProblem } from './pause';
import { spendPublicDemo } from './publicDemo';
import { nameOf } from './present';
import { marked } from './tableWords';
import { spendPass } from './receipt';
import { countUse } from './usage';

type Door = Infer<typeof door>;
type Status = Infer<typeof callStatus>;
export type Agent = Infer<typeof agent>;
export type Ending = {
  status: Exclude<Status, 'waiting' | 'running'>;
  problem?: string;
  result?: string;
};

const MINUTE = 60_000;
export const RESULT_KEPT_MS = 15 * MINUTE;
const GIVE_UP_MS = 10 * MINUTE;
const MAX_PROBLEM = 500;
const MAX_APPS = 200;
const KNOWN_AGENTS = ['Claude', 'ChatGPT', 'Cursor', 'Codex', 'Copilot', 'Gemini', 'Windsurf', 'Zed'];

export const browser: Agent = { name: 'Browser', verified: true };

export const agentOf = ({ agent, agentVerified, keyId }: Doc<'calls'>): Agent => ({
  name: agent,
  verified: agentVerified,
  keyId,
});

export const notConnected = (app: string) => `${app} is not connected any more, so nothing was done.`;

function usageLabel(call: Doc<'calls'>) {
  if (call.door === 'browser') return browser.name;
  const known = KNOWN_AGENTS.find((name) => call.agent.toLowerCase().includes(name.toLowerCase()));
  return known ?? 'Other AI apps';
}

export async function ruleOn(
  ctx: QueryCtx,
  args: {
    personId: Id<'people'>;
    actionId: Id<'actions'>;
    door: Door;
    agent?: Agent;
    input?: string;
    callId?: Id<'calls'>;
    askedAt?: number;
  },
): Promise<
  | { allowed: true; mode: 'run' | 'ask'; passId?: Id<'passes'>; byLimit?: boolean }
  | { allowed: false; locked: boolean; beyond?: string; problem: string }
> {
  const no = (problem: string, locked = false) => ({ allowed: false as const, locked, problem });
  const person = await ctx.db.get('people', args.personId);
  const action = await ctx.db.get('actions', args.actionId);
  const found = action && (await ctx.db.get('tools', action.toolId));
  const tool = found && marked(found);
  if (person?.status !== 'active') return no('Your access is paused. Ask an admin.');
  const paused = args.door === 'browser' ? null : await pausedProblem(ctx);
  if (paused) return no(paused);
  if (!tool) return no('This tool no longer exists.');
  const caller = args.agent && {
    agent: args.agent,
    connectedSince: await connectedSince(ctx, person._id, args.agent),
  };
  if (caller?.connectedSince === null) return no(notConnected(caller.agent.name));
  const held = levelIn((await accessOf(ctx, person)).get(tool._id));
  const isOpen = covers(held, action.level);
  const app = args.door === 'agent' ? args.agent : undefined;
  const pass = app ? await openPass(ctx, { ...args, agent: app }) : null;
  const isAllowed =
    isOpen || pass !== null || (app !== undefined && (await passOnTheWay(ctx, { ...args, agent: app, action })));
  const choices =
    args.door === 'browser'
      ? []
      : await ctx.db
          .query('agentSettings')
          .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id).eq('key', action.name))
          .take(MAX_APPS);
  const isForPeople = action.check === 'people';
  const rule = ruleFor({
    tool,
    action: isForPeople && args.door === 'browser' ? { ...action, check: 'run' } : action,
    held: isAllowed ? action.level : held,
    choice: choiceFor(choices, caller),
  });
  if (rule === 'unavailable') return no(`${tool.name} is not available right now.`);
  const owner = await nameOf(ctx, tool.ownerId);
  if (rule === 'disabled') {
    return no(`"${action.title}" is turned off in ${tool.name}. ${owner}, who runs it, can turn it on.`);
  }
  if (rule === 'never' && isForPeople) {
    const inBrowser = isOpen
      ? `${person.name} can do it in the browser.`
      : `${owner} decides who can do it in the browser.`;
    return no(`"${action.title}" in ${tool.name} is for people only, AI apps can't do it. ${inBrowser}`);
  }
  if (rule === 'never') {
    return no(
      `${person.name} turned "${action.title}" off for AI apps. Only ${person.name} can turn it on again: ${appLink(`/tools/${tool.slug}`)}`,
    );
  }
  if (rule === 'locked') {
    return no(`"${action.title}" in ${tool.name} is locked for ${person.name}. ${owner} decides who can use it.`, true);
  }
  const isExactlyAllowed = pass !== null && !hasGaps(action, pass);
  const isStarting = args.door === 'agent' && args.callId === undefined;
  const byLimit = action.check === 'limit' && isStarting && !isExactlyAllowed;
  const beyond = byLimit ? await beyondLimit(ctx, { ...args, action, input: args.input ?? '{}' }) : null;
  if (beyond && tool.ownerId === person._id) return { allowed: true, mode: 'ask' };
  if (beyond) {
    const problem = `${beyond} So nothing was done, and ${owner} decides about this one. Do not split it up, smaller parts are added together.`;
    return { ...no(problem, true), beyond };
  }
  return { allowed: true, mode: pass && !isOpen && hasGaps(action, pass) ? 'ask' : rule, passId: pass?._id, byLimit };
}

function keptInput(tool: Doc<'tools'>, action: Doc<'actions'> | undefined, sent: string | undefined) {
  if (!tool.logInputs || sent === undefined) return {};
  const input = readInput(sent);
  const inputs = keptText(input);
  if (!action?.confirmLabel || inputProblem(action.inputSchema, sent)) return { inputs };
  return { inputs, label: labelOf(action, maskedInput(input)) };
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
    why?: string;
    status: Status;
    problem?: string;
  },
) {
  await spendPublicDemo(ctx, 'demoWrites');
  const { tool, action, agent, input } = args;
  if (args.status === 'refused')
    await countEnding(ctx, { ...args, toolId: tool._id, actionId: action?._id }, 'refused');
  return await ctx.db.insert('calls', {
    personId: args.personId,
    toolId: tool._id,
    actionId: action?._id,
    toolName: tool.name,
    actionTitle: action?.title ?? args.title ?? '',
    agent: agent.name,
    agentVerified: agent.verified,
    keyId: agent.keyId,
    door: args.door,
    account: tool.account ?? 'none',
    ...keptInput(tool, action, input),
    why: args.why && maskedText(args.why),
    status: args.status,
    problem: args.problem,
  });
}

export async function countCall(ctx: MutationCtx, callId: Id<'calls'>) {
  const call = await ctx.db.get('calls', callId);
  if (!call) return;
  await countUse(ctx, { toolId: call.toolId, personId: call.personId, through: usageLabel(call) });
  await countPerson(ctx, call);
}

export async function countSoon(ctx: MutationCtx, callId: Id<'calls'>) {
  await ctx.scheduler.runAfter(0, internal.calls.count, { callId });
}

type Rule = { passId?: Id<'passes'>; byLimit?: boolean; input: string };

export async function startCall(ctx: MutationCtx, callId: Id<'calls'>, rule: Rule) {
  const { passId, byLimit, input } = rule;
  if (passId) await spendPass(ctx, callId, { passId, input });
  const call = await ctx.db.get('calls', callId);
  const action = call?.actionId && (await ctx.db.get('actions', call.actionId));
  if (!action) return;
  await ctx.db.patch('calls', callId, { status: 'running', byLimit, counted: countedFor(action, input) });
  await closeSame(ctx, call, action, rule);
  await countSoon(ctx, callId);
  await ctx.scheduler.runAfter(GIVE_UP_MS, internal.calls.giveUp, { callId });
}

const WENT_AHEAD = 'The same one went ahead already, so this was closed. If that one failed, ask again.';

async function closeSame(ctx: MutationCtx, { _id, personId }: Doc<'calls'>, action: Doc<'actions'>, sent: Rule) {
  const key = sameKey(action, sent.input);
  const isSame = ({ actionId, input }: { actionId: Id<'actions'>; input?: string }) =>
    actionId === action._id && Boolean(input) && sameKey(action, input ?? '') === key;
  for (const request of await waitingOf(ctx, personId, action.toolId)) {
    if (request.attempt && isSame(request.attempt)) await closeUndecided(ctx, request, WENT_AHEAD, WENT_AHEAD);
  }
  for (const pass of await livePassesOf(ctx, personId)) {
    if (pass.usedAt === undefined && isSame(pass)) await endPass(ctx, pass, 'the same one went ahead already');
  }
  const own = await checkOf(ctx, _id);
  for (const check of await waitingChecks(ctx, personId)) {
    if (isSame(check) && isSamePlace(check.place, own?.place)) {
      await endCall(ctx, check.callId, { status: 'stopped', problem: WENT_AHEAD });
    }
  }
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
  const tool = await ctx.db.get('tools', call.toolId);
  const why = tool?.logInputs ? call.why : undefined;
  await ctx.db.patch('calls', callId, { status, problem: problem?.slice(0, MAX_PROBLEM), why });
  await countEnding(ctx, call, status);
  const job = await jobOf(ctx, callId);
  if (job) await ctx.db.delete('jobs', job._id);
  const check = await checkOf(ctx, callId);
  if (!check) return;
  await ctx.db.patch('checks', check._id, { status: status === 'refused' ? 'failed' : status, result });
  await ctx.scheduler.runAfter(RESULT_KEPT_MS, internal.checks.forget, { checkId: check._id });
}
