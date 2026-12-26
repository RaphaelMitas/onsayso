import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { Agent } from './gateway';

const MAX_SEEN = 200;
export const MAX_KEYS = 20;

export type ConnectedApp = {
  key: string;
  app: { type: 'key'; id: Id<'agentKeys'> } | { type: 'signIn'; agent: string };
  keyId: Id<'agentKeys'> | null;
  name: string;
  verified: boolean;
  madeAt: number;
  lastUsedAt: number | null;
};

export async function keysOf(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('agentKeys')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('revoked', false))
    .order('desc')
    .take(MAX_KEYS);
}

export async function signInsOf(ctx: QueryCtx, personId: Id<'people'>, agent?: string) {
  const seen = await ctx.db
    .query('agentsSeen')
    .withIndex('by_person', (q) => (agent ? q.eq('personId', personId).eq('agent', agent) : q.eq('personId', personId)))
    .take(MAX_SEEN);
  return seen.filter((row) => row.keyId === undefined);
}

const isLive = ({ stoppedAt }: Doc<'agentsSeen'>) => stoppedAt === undefined;

export async function connectedSince(ctx: QueryCtx, personId: Id<'people'>, { name, keyId }: Agent) {
  if (keyId) {
    const key = await ctx.db.get('agentKeys', keyId);
    return key?.personId === personId && !key.revoked ? key._creationTime : null;
  }
  return (await signInsOf(ctx, personId, name)).find(isLive)?._creationTime ?? null;
}

export async function connectedApps(ctx: QueryCtx, personId: Id<'people'>): Promise<ConnectedApp[]> {
  const signIns = new Map<string, ConnectedApp>();
  for (const { agent, verified, lastUsedAt, _creationTime } of (await signInsOf(ctx, personId)).filter(isLive)) {
    const known = signIns.get(agent);
    signIns.set(agent, {
      key: agent,
      app: { type: 'signIn', agent },
      keyId: null,
      name: agent,
      verified,
      madeAt: known?.madeAt ?? _creationTime,
      lastUsedAt: Math.max(lastUsedAt, known?.lastUsedAt ?? 0),
    });
  }
  const keys = (await keysOf(ctx, personId)).map(({ _id, _creationTime, name, lastUsedAt }) => ({
    key: _id,
    app: { type: 'key' as const, id: _id },
    keyId: _id,
    name,
    verified: false,
    madeAt: _creationTime,
    lastUsedAt: lastUsedAt ?? null,
  }));
  return [...signIns.values(), ...keys].sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
}
