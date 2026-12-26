import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { gapsIn, readInput } from './input';

const MAX_PASSES = 100;
const MAX_OF_PERSON = 1000;

function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (typeof value !== 'object' || value === null) return value;
  const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(fields.map(([name, inner]) => [name, inOrder(inner)]));
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));

export const exactInput = (input: string) => JSON.stringify(inOrder(readInput(input)));

type Kept = Pick<Doc<'passes'>, 'input'>;

export const hasGaps = ({ inputSchema }: Doc<'actions'>, { input }: Kept) =>
  input !== '' && gapsIn(inputSchema, input).length > 0;

function isWithin({ inputSchema }: Doc<'actions'>, pass: Kept, sent: string) {
  const gaps = new Set(gapsIn(inputSchema, pass.input).map(({ name }) => name));
  const said = Object.entries(readInput(sent)).filter(([name]) => !gaps.has(name));
  return exactInput(JSON.stringify(Object.fromEntries(said))) === pass.input;
}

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
  const { input } = args;
  const action = input === undefined ? null : await ctx.db.get('actions', args.actionId);
  if (input === undefined || !action) return null;
  return passes.find((pass) => pass.usedAt === undefined && isWithin(action, pass, input)) ?? null;
}

export async function passOnTheWay(
  ctx: QueryCtx,
  { personId, action, input }: { personId: Id<'people'>; action: Doc<'actions'>; input?: string },
) {
  const sent = Object.entries(readInput(input ?? '{}'));
  if (action.level !== 'look' || sent.length === 0) return false;
  for (const pass of await passesOf(ctx, personId)) {
    const change = pass.toolId === action.toolId ? await ctx.db.get('actions', pass.actionId) : null;
    if (!change || !hasGaps(change, pass)) continue;
    const known = readInput(pass.input);
    if (sent.every(([name, value]) => Object.hasOwn(known, name) && isSame(known[name], value))) return true;
  }
  return false;
}

export async function passesOf(ctx: QueryCtx, personId: Id<'people'>) {
  const passes = await ctx.db
    .query('passes')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_OF_PERSON);
  return passes.filter(({ usedAt }) => usedAt === undefined);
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
