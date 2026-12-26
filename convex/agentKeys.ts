import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, mutation, query } from './_generated/server';
import { agentFrom } from './lib/agentName';
import { refuse } from './lib/refuse';
import { hashOf, newSecret } from './lib/secrets';
import { log, requireAdmin, requirePerson } from './lib/viewer';
import { endSignIns } from './lib/workosApps';

type Key = { id: Id<'agentKeys'>; name: string; createdAt: number; lastUsedAt: number | null };

const MAX_KEYS = 20;
const MAX_NAME = 60;
const SEEN_EVERY_MS = 60_000;
const NOTED_EVERY_MS = 60 * 60_000;
const MAX_SEEN = 200;
const RETRY_MS = [60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];

async function keysOf(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('agentKeys')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('revoked', false))
    .order('desc')
    .take(MAX_KEYS);
}

async function signInsOf(ctx: QueryCtx, personId: Id<'people'>, agent?: string) {
  const seen = await ctx.db
    .query('agentsSeen')
    .withIndex('by_person', (q) => (agent ? q.eq('personId', personId).eq('agent', agent) : q.eq('personId', personId)))
    .take(MAX_SEEN);
  return seen.filter((row) => row.keyId === undefined);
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

export async function stopAgents(ctx: MutationCtx, personId: Id<'people'>) {
  const person = await ctx.db.get('people', personId);
  if (!person) return;
  for (const { _id } of await keysOf(ctx, personId)) await ctx.db.patch('agentKeys', _id, { revoked: true });
  await stopSignIns(ctx, person, null);
}

export const list = query({
  args: {},
  handler: async (ctx): Promise<Key[]> => {
    const person = await requirePerson(ctx);
    return (await keysOf(ctx, person._id)).map((key) => ({
      id: key._id,
      name: key.name,
      createdAt: key._creationTime,
      lastUsedAt: key.lastUsedAt ?? null,
    }));
  },
});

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

export const revoke = mutation({
  args: { keyId: v.id('agentKeys') },
  handler: async (ctx, { keyId }): Promise<void> => {
    const person = await requirePerson(ctx);
    const key = await ctx.db.get('agentKeys', keyId);
    if (key?.personId !== person._id) refuse('This key no longer exists.');
    if (key.revoked) return;
    await ctx.db.patch('agentKeys', keyId, { revoked: true });
    await log(ctx, {
      kind: 'key.revoked',
      actorId: person._id,
      personId: person._id,
      detail: `Took back a personal key: ${key.name}`,
    });
  },
});

async function noteSeen(
  ctx: MutationCtx,
  known: Doc<'agentsSeen'> | undefined,
  seen: Omit<Doc<'agentsSeen'>, '_id' | '_creationTime' | 'lastUsedAt'>,
) {
  const lastUsedAt = Date.now();
  if (!known) await ctx.db.insert('agentsSeen', { ...seen, lastUsedAt });
  else if (lastUsedAt - known.lastUsedAt > NOTED_EVERY_MS) await ctx.db.patch('agentsSeen', known._id, { lastUsedAt });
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
    await noteSeen(ctx, known, seen);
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

type ConnectedApp = {
  key: string;
  app: { type: 'key'; id: Id<'agentKeys'> } | { type: 'signIn'; agent: string };
  name: string;
  verified: boolean;
  lastUsedAt: number | null;
};

export const connected = query({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }): Promise<ConnectedApp[]> => {
    await personToManage(ctx, personId);
    const signIns = new Map<string, ConnectedApp>();
    for (const { agent, verified, lastUsedAt, stoppedAt } of await signInsOf(ctx, personId)) {
      if (stoppedAt !== undefined || lastUsedAt < (signIns.get(agent)?.lastUsedAt ?? 0)) continue;
      signIns.set(agent, { key: agent, app: { type: 'signIn', agent }, name: agent, verified, lastUsedAt });
    }
    const keys = (await keysOf(ctx, personId)).map(({ _id: id, name, lastUsedAt }) => ({
      key: id,
      app: { type: 'key' as const, id },
      name,
      verified: false,
      lastUsedAt: lastUsedAt ?? null,
    }));
    return [...signIns.values(), ...keys].sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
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
      return await note(app.agent);
    }
    const key = await ctx.db.get('agentKeys', app.id);
    if (key?.personId !== personId || key.revoked) refuse('This is already disconnected.');
    await ctx.db.patch('agentKeys', app.id, { revoked: true });
    await note(key.name);
  },
});
