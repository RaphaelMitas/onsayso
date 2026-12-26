import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { readInput } from './input';

const MAX_PASSES = 100;

function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (typeof value !== 'object' || value === null) return value;
  const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(fields.map(([name, inner]) => [name, inOrder(inner)]));
}

export const exactInput = (input: string) => JSON.stringify(inOrder(readInput(input)));

export async function openPass(
  ctx: QueryCtx,
  args: { personId: Id<'people'>; actionId: Id<'actions'>; input?: string; callId?: Id<'calls'> },
) {
  const passes = await ctx.db
    .query('passes')
    .withIndex('by_person', (q) => q.eq('personId', args.personId).eq('actionId', args.actionId))
    .order('desc')
    .take(MAX_PASSES);
  if (args.callId) return passes.find(({ callId }) => callId === args.callId) ?? null;
  if (args.input === undefined || passes.length === 0) return null;
  const wanted = exactInput(args.input);
  return passes.find(({ usedAt, input }) => usedAt === undefined && input === wanted) ?? null;
}

export async function passFrom(ctx: QueryCtx, requestId: Id<'requests'>) {
  return await ctx.db
    .query('passes')
    .withIndex('by_request', (q) => q.eq('requestId', requestId))
    .unique();
}

export async function spendPass(ctx: MutationCtx, passId: Id<'passes'>, callId: Id<'calls'>) {
  await ctx.db.patch('passes', passId, { usedAt: Date.now(), callId, input: '' });
}

export async function unusedPasses(ctx: QueryCtx): Promise<Doc<'passes'>[]> {
  return await ctx.db
    .query('passes')
    .withIndex('by_use', (q) => q.eq('usedAt', undefined))
    .take(MAX_PASSES);
}
