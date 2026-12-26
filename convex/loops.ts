import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { appOf } from './lib/agentChoice';
import type { Agent } from './lib/gateway';
import { recordCall } from './lib/gateway';
import { limits } from './lib/limits';
import { appLink } from './lib/links';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { tell } from './lib/tell';
import { findAction } from './lib/toolNames';
import { activeAdmins, log, requireAdmin, requirePerson } from './lib/viewer';
import { agent as calledBy } from './schema';

const PAUSE_MINUTES = 10;
const PAUSE_MS = PAUSE_MINUTES * 60_000;
const MAX_APPS = 50;
const RECENT_MS = 3 * 24 * 60 * 60_000;
const SLOWED = 'Too many calls in a short time. More were turned away, and this line stands for all of them.';

type Caller = { personId: Id<'people'>; agent: Agent };

export const callerKey = ({ personId, agent }: Caller) => `${personId} ${appOf(agent)}`;

export async function pauseOf(ctx: QueryCtx, { personId, agent }: Caller) {
  return await ctx.db
    .query('agentPauses')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('app', appOf(agent)))
    .first();
}

export function pauseWords({ agent, until }: Doc<'agentPauses'>, person: string) {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
  return `${agent} made far too many calls in a short time and looked stuck, so it is paused for ${minutes} more minutes. Stop calling tools. Tell ${person} what you were doing. ${person} can let you go on earlier: ${appLink('/checks')}`;
}

async function recordSlowed(ctx: MutationCtx, { personId, agent }: Caller, name: string) {
  const person = await ctx.db.get('people', personId);
  const found = person && (await findAction(ctx, { person, agent }, name));
  if (!found) return;
  const { tool, action } = found;
  await recordCall(ctx, { personId, tool, action, agent, door: 'agent', status: 'refused', problem: SLOWED });
}

export const slowed = internalMutation({
  args: { personId: v.id('people'), agent: calledBy, name: v.string(), isStuck: v.boolean() },
  handler: async (ctx, { name, isStuck, ...caller }) => {
    const { personId, agent } = caller;
    if ((await limits.limit(ctx, 'slowedRecords', { key: callerKey(caller) })).ok)
      await recordSlowed(ctx, caller, name);
    if (!isStuck || (await pauseOf(ctx, caller))) return;
    const until = Date.now() + PAUSE_MS;
    const pauseId = await ctx.db.insert('agentPauses', { personId, app: appOf(agent), agent: agent.name, until });
    await ctx.scheduler.runAt(until, internal.loops.end, { pauseId });
    const detail = `${agent.name} made far too many calls in a short time and was paused for ${PAUSE_MINUTES} minutes`;
    await log(ctx, { kind: 'agent.looped', personId, detail });
    if (!(await limits.limit(ctx, 'loopMails', { key: callerKey(caller) })).ok) return;
    const person = await nameOf(ctx, personId);
    await tell(ctx, await activeAdmins(ctx), {
      subject: `${agent.name} of ${person} looked stuck and was paused`,
      lines: [
        `${detail}. It works for ${person}, who can let it go on earlier.`,
        `If it happens again, talk to ${person}, or disconnect it.`,
      ],
      button: { label: 'See their AI apps', path: `/access?who=${personId}` },
    });
  },
});

export const recent = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const events = await ctx.db
      .query('events')
      .withIndex('by_kind', (q) => q.eq('kind', 'agent.looped').gt('_creationTime', Date.now() - RECENT_MS))
      .order('desc')
      .take(MAX_APPS);
    return await Promise.all(
      events.map(async ({ _id, _creationTime, personId, detail }) => ({
        id: _id,
        at: _creationTime,
        person: personId ? { id: personId, name: (await nameOf(ctx, personId)) ?? 'Someone who left' } : null,
        detail,
      })),
    );
  },
});

export const end = internalMutation({
  args: { pauseId: v.id('agentPauses') },
  handler: async (ctx, { pauseId }) => {
    if (await ctx.db.get('agentPauses', pauseId)) await ctx.db.delete('agentPauses', pauseId);
  },
});

export const paused = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const pauses = await ctx.db
      .query('agentPauses')
      .withIndex('by_person', (q) => q.eq('personId', person._id))
      .take(MAX_APPS);
    return pauses.map(({ _id, agent, until }) => ({ id: _id, agent, until }));
  },
});

export const goOn = mutation({
  args: { pauseId: v.id('agentPauses') },
  handler: async (ctx, { pauseId }): Promise<void> => {
    const person = await requirePerson(ctx);
    const pause = await ctx.db.get('agentPauses', pauseId);
    if (pause?.personId !== person._id) refuse('This app is not paused any more.');
    await ctx.db.delete('agentPauses', pauseId);
    await limits.reset(ctx, 'agentRequests', { key: `${person._id} ${pause.app}` });
    const detail = `${person.name} let ${pause.agent} go on`;
    await log(ctx, { kind: 'agents.resumed', actorId: person._id, personId: person._id, detail });
  },
});
