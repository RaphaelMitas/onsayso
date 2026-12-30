import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, mutation, query } from './_generated/server';
import { waitingChecks } from './checks';
import { settle } from './jobs';
import { appOf } from './lib/agentChoice';
import { agentFrom } from './lib/agentName';
import type { ConnectedApp } from './lib/connectedApps';
import { connectedApps, firstSeen, keysOf, MAX_KEYS, signInsOf } from './lib/connectedApps';
import { agentOf, endCall, notConnected } from './lib/gateway';
import { endPass, livePassesOf } from './lib/passes';
import { refuse } from './lib/refuse';
import { forgetDevices } from './lib/ring';
import { hashOf, newSecret } from './lib/secrets';
import { log, requireAdmin, requirePerson } from './lib/viewer';
import { endSignIns } from './lib/workosApps';

const MAX_NAME = 60;
const SEEN_EVERY_MS = 60_000;
const NOTED_EVERY_MS = 60 * 60_000;
const MAX_SEEN = 200;
const MAX_JOBS = 200;
const MAX_CHOICES = 1000;
const RETRY_MS = [60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];

async function endWaiting(ctx: MutationCtx, personId: Id<'people'>, app: string | null) {
  const isGone = (call: Doc<'calls'>) => app === null || appOf(agentOf(call)) === app;
  for (const { callId } of await waitingChecks(ctx, personId)) {
    const call = await ctx.db.get('calls', callId);
    if (call && isGone(call)) await endCall(ctx, callId, { status: 'refused', problem: notConnected(call.agent) });
  }
  const jobs = await ctx.db
    .query('jobs')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('status', 'queued'))
    .take(MAX_JOBS);
  for (const job of jobs) {
    const call = await ctx.db.get('calls', job.callId);
    if (call?.door === 'agent' && isGone(call))
      await settle(ctx, job, { ok: false, ended: 'refused', problem: notConnected(call.agent) });
  }
}

async function forgetApp(ctx: MutationCtx, personId: Id<'people'>, app: string | null) {
  await endWaiting(ctx, personId, app);
  const choices = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_CHOICES);
  for (const { _id, agent, choice } of choices) {
    if (choice === 'run' && (app === null || agent === app)) await ctx.db.delete('agentSettings', _id);
  }
}

async function stopSignIns(ctx: MutationCtx, person: Doc<'people'>, agent: string | null) {
  const stoppedAt = Date.now();
  if (agent === null) await ctx.db.patch('people', person._id, { agentsStoppedAt: stoppedAt });
  for (const row of await signInsOf(ctx, person._id, agent ?? undefined)) {
    if (row.stoppedAt === undefined) await ctx.db.patch('agentsSeen', row._id, { stoppedAt });
  }
  if (person.subject) {
    const wanted = { subject: person.subject, agent, attempt: 0 };
    await ctx.scheduler.runAfter(0, internal.agentKeys.release, wanted);
  }
}

async function stopAgents(ctx: MutationCtx, personId: Id<'people'>) {
  const person = await ctx.db.get('people', personId);
  if (!person) return;
  for (const { _id } of await keysOf(ctx, personId)) await ctx.db.patch('agentKeys', _id, { revoked: true });
  await stopSignIns(ctx, person, null);
  await forgetApp(ctx, personId, null);
}

export async function shutOut(ctx: MutationCtx, personId: Id<'people'>) {
  await stopAgents(ctx, personId);
  await forgetDevices(ctx, personId);
  for (const pass of await livePassesOf(ctx, personId)) await endPass(ctx, pass, 'the access was paused');
}

export const create = action({
  args: { name: v.string() },
  handler: async (ctx, { name }): Promise<{ key: string; keyId: Id<'agentKeys'> }> => {
    const key = newSecret('kl');
    const keyId = await ctx.runMutation(internal.agentKeys.save, { name, hash: await hashOf(key) });
    return { key, keyId };
  },
});

export const save = internalMutation({
  args: { name: v.string(), hash: v.string() },
  handler: async (ctx, args): Promise<Id<'agentKeys'>> => {
    const person = await requirePerson(ctx);
    const name = args.name.trim().slice(0, MAX_NAME);
    if (!name) refuse('Enter a name.');
    if ((await keysOf(ctx, person._id)).length === MAX_KEYS) refuse('Remove a key you no longer use first.');
    const keyId = await ctx.db.insert('agentKeys', { personId: person._id, name, hash: args.hash, revoked: false });
    await log(ctx, {
      kind: 'key.created',
      actorId: person._id,
      personId: person._id,
      detail: `Made a personal key: ${name}`,
    });
    return keyId;
  },
});

async function noteSeen(
  ctx: MutationCtx,
  known: Doc<'agentsSeen'> | undefined,
  seen: Omit<Doc<'agentsSeen'>, '_id' | '_creationTime' | 'lastUsedAt'>,
) {
  const lastUsedAt = Date.now();
  const { since } = seen;
  if (!known) await ctx.db.insert('agentsSeen', { ...seen, lastUsedAt });
  else if (lastUsedAt - known.lastUsedAt > NOTED_EVERY_MS || since !== known.since) {
    await ctx.db.patch('agentsSeen', known._id, { lastUsedAt, since });
  }
}

export const use = internalMutation({
  args: { hash: v.string() },
  handler: async (ctx, { hash }) => {
    const key = await ctx.db
      .query('agentKeys')
      .withIndex('by_hash', (q) => q.eq('hash', hash))
      .unique();
    if (!key || key.revoked) return null;
    if (Date.now() - (key.lastUsedAt ?? 0) > SEEN_EVERY_MS) {
      await ctx.db.patch('agentKeys', key._id, { lastUsedAt: Date.now() });
    }
    const { personId, name: agent } = key;
    const seen = await ctx.db
      .query('agentsSeen')
      .withIndex('by_person', (q) => q.eq('personId', personId).eq('agent', agent))
      .take(MAX_SEEN);
    const known = seen.find((row) => row.keyId === key._id);
    await noteSeen(ctx, known, { personId, agent, verified: false, keyId: key._id });
    return { personId, name: agent, keyId: key._id };
  },
});

export const arrive = internalMutation({
  args: {
    personId: v.id('people'),
    agent: v.string(),
    verified: v.boolean(),
    issuedAt: v.number(),
    sid: v.optional(v.string()),
  },
  handler: async (ctx, { issuedAt, ...seen }): Promise<boolean> => {
    const person = await ctx.db.get('people', seen.personId);
    if (!person || issuedAt <= (person.agentsStoppedAt ?? -1)) return false;
    const rows = await signInsOf(ctx, person._id, seen.agent);
    const isStopped = ({ stoppedAt, sid }: Doc<'agentsSeen'>) =>
      stoppedAt !== undefined && (issuedAt <= stoppedAt || (sid !== undefined && sid === seen.sid));
    if (rows.some(isStopped)) return false;
    const known = rows.find((row) => row.stoppedAt === undefined && row.sid === seen.sid);
    const { agent, verified } = seen;
    const since = known?.since ?? (await firstSeen(ctx, person, { agent, verified, rows }));
    await noteSeen(ctx, known, { ...seen, since });
    return true;
  },
});

export const release = internalAction({
  args: { subject: v.string(), agent: v.union(v.string(), v.null()), attempt: v.number() },
  handler: async (ctx, { attempt, ...wanted }) => {
    if (env.DEMO_JWKS || !env.WORKOS_API_KEY || !env.AUTHKIT_DOMAIN) return;
    if (
      await endSignIns(wanted.subject, ({ client_id }) => !wanted.agent || agentFrom(client_id).name === wanted.agent)
    ) {
      return;
    }
    if (attempt < RETRY_MS.length) {
      await ctx.scheduler.runAfter(RETRY_MS[attempt], internal.agentKeys.release, { ...wanted, attempt: attempt + 1 });
    } else console.error('WorkOS did not end the sign-in of an AI app. It stays shut out here.');
  },
});

async function personToManage(ctx: QueryCtx, personId: Id<'people'>) {
  const viewer = await requirePerson(ctx);
  if (viewer._id !== personId) await requireAdmin(ctx);
  const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
  return { viewer, person };
}

export const connected = query({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }): Promise<ConnectedApp[]> => {
    await personToManage(ctx, personId);
    return await connectedApps(ctx, personId);
  },
});

export const disconnect = mutation({
  args: {
    personId: v.id('people'),
    app: v.union(
      v.object({ type: v.literal('key'), id: v.id('agentKeys') }),
      v.object({ type: v.literal('signIn'), agent: v.string() }),
      v.object({ type: v.literal('all') }),
    ),
  },
  handler: async (ctx, { personId, app }) => {
    const { viewer, person } = await personToManage(ctx, personId);
    const note = async (what: string) =>
      await log(ctx, {
        kind: 'agent.disconnected',
        actorId: viewer._id,
        personId,
        detail: viewer._id === personId ? `Disconnected ${what}` : `Disconnected ${what} of ${person.name}`,
      });
    if (app.type === 'all') {
      await stopAgents(ctx, personId);
      return await note('all AI apps');
    }
    if (app.type === 'signIn') {
      await stopSignIns(ctx, person, app.agent);
      await forgetApp(ctx, personId, app.agent);
      return await note(app.agent);
    }
    const key = await ctx.db.get('agentKeys', app.id);
    if (key?.personId !== personId || key.revoked) refuse('This is already disconnected.');
    await ctx.db.patch('agentKeys', app.id, { revoked: true });
    await forgetApp(ctx, personId, app.id);
    await note(key.name);
  },
});
