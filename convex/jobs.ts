import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { UNKNOWN } from './calls';
import { connectorWith } from './connectors';
import { agentOf, jobOf, ruleOn } from './lib/gateway';
import { CLAIM_WITHIN_MS, REPORT_WITHIN_MS } from './lib/jobTimes';
import type { Outcome } from './lib/outcome';
import { clip, outcome } from './lib/outcome';

const MAX_WAITING = 50;
const OFFLINE = 'The office connector is offline, so nothing happened. Try again later.';

export async function settle(ctx: MutationCtx, job: Doc<'jobs'>, result: Outcome) {
  await ctx.db.patch('jobs', job._id, { status: 'answered', result: JSON.stringify(result) });
}

export const queue = internalMutation({
  args: { callId: v.id('calls'), input: v.string() },
  handler: async (ctx, { callId, input }): Promise<string | null> => {
    const call = await ctx.db.get('calls', callId);
    const action = call?.actionId && (await ctx.db.get('actions', call.actionId));
    const tool = action && (await ctx.db.get('tools', action.toolId));
    if (!call || !tool) return 'This action no longer exists.';
    const connector = tool.connectorId && (await ctx.db.get('connectors', tool.connectorId));
    if (!connector || connector.revoked) return `${tool.name} is not connected to the office network yet.`;
    const jobId = await ctx.db.insert('jobs', {
      connectorId: connector._id,
      callId,
      personId: call.personId,
      toolId: tool._id,
      actionId: action._id,
      toolSlug: tool.slug,
      action: action.remoteName,
      input,
      status: 'queued',
    });
    await ctx.scheduler.runAfter(CLAIM_WITHIN_MS, internal.jobs.expire, { jobId });
    return null;
  },
});

export const answer = internalQuery({
  args: { callId: v.id('calls') },
  handler: async (ctx, { callId }): Promise<Outcome | null> => {
    const job = await jobOf(ctx, callId);
    if (!job) return { ok: false, ended: 'unknown', problem: UNKNOWN };
    return job.result === undefined ? null : JSON.parse(job.result);
  },
});

export const waiting = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const connector = await connectorWith(ctx, key);
    const jobs = await ctx.db
      .query('jobs')
      .withIndex('by_connector', (q) => q.eq('connectorId', connector._id).eq('status', 'queued'))
      .take(MAX_WAITING);
    return jobs.map((job) => job._id);
  },
});

export const claim = mutation({
  args: { key: v.string(), jobId: v.id('jobs') },
  handler: async (ctx, { key, jobId }) => {
    const connector = await connectorWith(ctx, key);
    const job = await ctx.db.get('jobs', jobId);
    if (job?.connectorId !== connector._id || job.status !== 'queued') return null;
    if (Date.now() - job._creationTime >= CLAIM_WITHIN_MS) return null;
    const call = await ctx.db.get('calls', job.callId);
    const tool = await ctx.db.get('tools', job.toolId);
    const person = await ctx.db.get('people', job.personId);
    if (call?.status !== 'running' || tool?.connectorId !== connector._id || !person) return null;
    const rule = await ruleOn(ctx, {
      personId: person._id,
      actionId: job.actionId,
      door: call.door,
      agent: call.door === 'agent' ? agentOf(call) : undefined,
      input: job.input,
      callId: call._id,
    });
    if (!rule.allowed) {
      await settle(ctx, job, { ok: false, ended: 'refused', problem: rule.problem });
      return null;
    }
    await ctx.db.patch('jobs', jobId, { status: 'claimed' });
    await ctx.scheduler.runAfter(REPORT_WITHIN_MS, internal.jobs.abandon, { jobId });
    return { tool: job.toolSlug, action: job.action, input: job.input, person: person.email };
  },
});

export const report = mutation({
  args: { key: v.string(), jobId: v.id('jobs'), outcome },
  handler: async (ctx, { key, jobId, outcome: result }) => {
    const connector = await connectorWith(ctx, key);
    const job = await ctx.db.get('jobs', jobId);
    if (job?.connectorId !== connector._id || job.status !== 'claimed') return;
    await settle(ctx, job, result.ok ? { ok: true, text: clip(result.text) } : result);
  },
});

export const expire = internalMutation({
  args: { jobId: v.id('jobs') },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get('jobs', jobId);
    if (job?.status === 'queued') await settle(ctx, job, { ok: false, problem: OFFLINE });
  },
});

export const abandon = internalMutation({
  args: { jobId: v.id('jobs') },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get('jobs', jobId);
    if (job?.status !== 'claimed') return;
    const action = await ctx.db.get('actions', job.actionId);
    await settle(
      ctx,
      job,
      action?.level === 'look'
        ? { ok: false, problem: 'The office connector did not answer.' }
        : { ok: false, ended: 'unknown', problem: UNKNOWN },
    );
  },
});
