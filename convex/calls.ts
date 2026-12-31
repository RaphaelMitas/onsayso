import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { ActionCtx, MutationCtx, QueryCtx } from './_generated/server';
import { action, internalAction, internalMutation } from './_generated/server';
import { openCheck } from './checks';
import type { Level } from './lib/access';
import { agentOf, browser, checkOf, countCall, endCall, recordCall, ruleOn, startCall } from './lib/gateway';
import { gapsIn, inputProblem } from './lib/input';
import type { Outcome } from './lib/outcome';
import { clip, outcome } from './lib/outcome';
import { refuse } from './lib/refuse';
import { findAction } from './lib/toolNames';
import { requirePerson } from './lib/viewer';
import { splitWhy } from './lib/why';
import { foreseenProblem } from './samples';
import { agent } from './schema';
import { DID_NOT_FIT, planOn } from './tables';

const JOB_POLL_MS = 300;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Run = {
  callId: Doc<'calls'>['_id'];
  personId: Doc<'people'>['_id'];
  kind: Doc<'tools'>['kind'];
  toolId: Doc<'tools'>['_id'];
  slug: string;
  remoteName: string;
  level: Level;
  input: string;
};

export type Started =
  | { type: 'refused'; problem: string; locked: { slug: string; level: Level } | null }
  | { type: 'run'; run: Run }
  | { type: 'ask'; checkId: Doc<'checks'>['_id']; confirmLabel: string; message: string };

function runOf(call: Pick<Run, 'callId' | 'personId' | 'input'>, tool: Doc<'tools'>, action: Doc<'actions'>): Run {
  return {
    ...call,
    kind: tool.kind,
    toolId: tool._id,
    slug: tool.slug,
    remoteName: action.remoteName,
    level: action.level,
  };
}

async function lookAhead(ctx: QueryCtx, args: Parameters<typeof foreseenProblem>[1]) {
  if (args.tool.kind !== 'table') {
    const problem = await foreseenProblem(ctx, args);
    return { problem, kept: problem ?? undefined };
  }
  const { plan, place } = await planOn(ctx, { ...args, remoteName: args.action.remoteName });
  return plan.ok ? { problem: null, place } : { problem: plan.problem, kept: DID_NOT_FIT };
}

const attempt = v.object({
  personId: v.id('people'),
  agent,
  name: v.string(),
  input: v.string(),
});

export async function startAction(
  ctx: MutationCtx,
  { personId, agent, name, input: sent }: Infer<typeof attempt>,
): Promise<Started> {
  const no = (problem: string, locked: { slug: string; level: Level } | null = null) => ({
    type: 'refused' as const,
    problem,
    locked,
  });
  const person = await ctx.db.get('people', personId);
  const found = person && (await findAction(ctx, { person, agent }, name));
  if (!found) return no(`There is no action called "${name}". Use find_tools to see what there is.`);
  const { tool, action } = found;
  const { input, why } = splitWhy(action, sent);
  const rule = await ruleOn(ctx, { personId, actionId: action._id, door: 'agent', agent, input });
  const entry = { personId, tool, action, agent, door: 'agent' as const, input, why };
  const problem = inputProblem(action.inputSchema, input);
  if (!rule.allowed && !(rule.beyond && problem)) {
    await recordCall(ctx, { ...entry, status: 'refused', problem: rule.problem });
    return no(rule.problem, rule.locked ? { slug: tool.slug, level: action.level } : null);
  }
  if (problem) {
    return no(
      gapsIn(action.inputSchema, input).length > 0
        ? `${problem} Nothing was done. Look it up if you can, otherwise ask ${person.name} for it.`
        : `${problem} Expected: ${action.inputSchema}`,
    );
  }
  if (!rule.allowed) return no(rule.problem);
  if (rule.mode === 'ask') {
    const { problem: foreseen, kept, place } = await lookAhead(ctx, { person, tool, action, input });
    if (!foreseen) return { type: 'ask', ...(await openCheck(ctx, { ...entry, place })) };
    await recordCall(ctx, { ...entry, why: undefined, status: 'failed', problem: kept });
    return no(`${foreseen} ${person.name} was not asked.`);
  }
  const callId = await recordCall(ctx, { ...entry, status: 'running' });
  await startCall(ctx, callId, { ...rule, input });
  return { type: 'run', run: runOf({ callId, personId, input }, tool, action) };
}

export const start = internalMutation({ args: attempt, handler: startAction });

async function throughConnector(ctx: ActionCtx, { callId, input }: Run): Promise<Outcome> {
  const problem = await ctx.runMutation(internal.jobs.queue, { callId, input });
  if (problem) return { ok: false, problem };
  for (;;) {
    const answer = await ctx.runQuery(internal.jobs.answer, { callId });
    if (answer) return answer;
    await pause(JOB_POLL_MS);
  }
}

async function outcomeOf(ctx: ActionCtx, run: Run): Promise<Outcome> {
  const { personId, toolId, remoteName, input } = run;
  try {
    if (run.kind === 'sample')
      return await ctx.runMutation(internal.samples.run, { personId, toolId, remoteName, input });
    if (run.kind === 'table')
      return await ctx.runMutation(internal.tables.run, { callId: run.callId, toolId, remoteName, input });
    if (run.kind === 'cloud')
      return await ctx.runAction(internal.composio.run, { personId, toolId, remoteName, input });
    return await throughConnector(ctx, run);
  } catch (error) {
    console.error(error);
    return run.level === 'look'
      ? { ok: false, problem: 'The tool did not answer.' }
      : { ok: false, ended: 'unknown', problem: UNKNOWN };
  }
}

export const UNKNOWN = 'It is not clear if this went through. Look in the tool before you try again.';

export async function carryOut(ctx: ActionCtx, run: Run): Promise<Outcome> {
  const answer = await outcomeOf(ctx, run);
  const result = answer.ok ? { ...answer, text: clip(answer.text) } : answer;
  await ctx.runMutation(internal.calls.finish, { callId: run.callId, outcome: result });
  return result;
}

export const beginLook = internalMutation({
  args: { actionId: v.id('actions'), input: v.string() },
  handler: async (ctx, { actionId, input }): Promise<Run> => {
    const { _id: personId } = await requirePerson(ctx);
    const chosen = await ctx.db.get('actions', actionId);
    const tool = chosen && (await ctx.db.get('tools', chosen.toolId));
    if (!tool || chosen.level !== 'look') refuse('Only actions that look something up can be tried here.');
    const rule = await ruleOn(ctx, { personId, actionId, door: 'browser' });
    const problem = rule.allowed ? inputProblem(chosen.inputSchema, input) : rule.problem;
    if (problem) refuse(problem);
    const entry = { personId, tool, action: chosen, agent: browser, door: 'browser' as const, input };
    const callId = await recordCall(ctx, { ...entry, status: 'running' });
    await startCall(ctx, callId, { input });
    return runOf({ callId, personId, input }, tool, chosen);
  },
});

export const look = action({
  args: { actionId: v.id('actions'), input: v.string() },
  handler: async (ctx, args): Promise<Outcome> =>
    await carryOut(ctx, await ctx.runMutation(internal.calls.beginLook, args)),
});

export const finish = internalMutation({
  args: { callId: v.id('calls'), outcome },
  handler: async (ctx, { callId, outcome: result }) => {
    await endCall(
      ctx,
      callId,
      result.ok
        ? { status: 'done', result: result.text }
        : { status: result.ended ?? 'failed', problem: result.problem, result: result.detail },
    );
  },
});

export const beginApproved = internalMutation({
  args: { callId: v.id('calls') },
  handler: async (ctx, { callId }): Promise<Run | null> => {
    const call = await ctx.db.get('calls', callId);
    const check = await checkOf(ctx, callId);
    const action = check && (await ctx.db.get('actions', check.actionId));
    const tool = action && (await ctx.db.get('tools', action.toolId));
    if (!call || !tool || check.status !== 'running' || check.input === undefined) return null;
    const { personId, input } = check;
    const rule = await ruleOn(ctx, {
      personId,
      actionId: action._id,
      door: 'agent',
      agent: agentOf(call),
      input,
      callId,
    });
    if (!rule.allowed) {
      await endCall(ctx, callId, { status: 'refused', problem: rule.problem });
      return null;
    }
    return runOf({ callId, personId, input }, tool, action);
  },
});

export const runApproved = internalAction({
  args: { callId: v.id('calls') },
  handler: async (ctx, { callId }) => {
    const run = await ctx.runMutation(internal.calls.beginApproved, { callId });
    if (run) await carryOut(ctx, run);
  },
});

export const count = internalMutation({
  args: { callId: v.id('calls') },
  handler: async (ctx, { callId }) => await countCall(ctx, callId),
});

export const giveUp = internalMutation({
  args: { callId: v.id('calls') },
  handler: async (ctx, { callId }) => {
    const call = await ctx.db.get('calls', callId);
    if (call?.status === 'running') await endCall(ctx, callId, { status: 'unknown', problem: UNKNOWN });
  },
});
