import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { accessOf, covers, levelIn } from './access';
import { appOf } from './agentChoice';
import type { Agent } from './gateway';
import { gapsIn, readInput } from './input';
import { nameOf, personCard } from './present';
import { log } from './viewer';

const MAX_PASSES = 100;
const MAX_LIVE = 500;
const MAX_OF_PERSON = 1000;
export const LOOK_UP_MS = 15 * 60_000;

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

export async function isPassOf(ctx: QueryCtx, pass: Doc<'passes'>, agent: Agent) {
  if (pass.agent) return appOf(pass.agent) === appOf(agent);
  return (await ctx.db.get('requests', pass.requestId))?.agent === agent.name;
}

export async function openPass(
  ctx: QueryCtx,
  args: { personId: Id<'people'>; actionId: Id<'actions'>; agent: Agent; input?: string; callId?: Id<'calls'> },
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
  for (const pass of passes) {
    if (pass.usedAt === undefined && isWithin(action, pass, input) && (await isPassOf(ctx, pass, args.agent))) {
      return pass;
    }
  }
  return null;
}

export async function passOnTheWay(
  ctx: QueryCtx,
  args: { personId: Id<'people'>; action: Doc<'actions'>; agent: Agent; input?: string },
) {
  const { personId, action, agent } = args;
  const sent = Object.entries(readInput(args.input ?? '{}'));
  if (action.level !== 'look' || sent.length === 0) return false;
  for (const pass of await livePassesOf(ctx, personId)) {
    if (pass.toolId !== action.toolId || !(await isPassOf(ctx, pass, agent))) continue;
    if ((await ctx.db.get('actions', pass.actionId))?.level !== 'change') continue;
    const known = readInput(pass.input);
    if (sent.every(([name, value]) => Object.hasOwn(known, name) && isSame(known[name], value))) return true;
  }
  return false;
}

const isLive = ({ usedAt, input }: Doc<'passes'>) =>
  usedAt === undefined || (input !== '' && usedAt > Date.now() - LOOK_UP_MS);

export async function livePassesOf(ctx: QueryCtx, personId: Id<'people'>) {
  const passes = await ctx.db
    .query('passes')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_OF_PERSON);
  return passes.filter(isLive);
}

export async function passFrom(ctx: QueryCtx, requestId: Id<'requests'>) {
  return await ctx.db
    .query('passes')
    .withIndex('by_request', (q) => q.eq('requestId', requestId))
    .unique();
}

export async function unusedPasses(ctx: QueryCtx): Promise<Doc<'passes'>[]> {
  return await ctx.db
    .query('passes')
    .withIndex('by_use', (q) => q.eq('usedAt', undefined))
    .take(MAX_LIVE);
}

export async function onceOn(ctx: QueryCtx, tool: Doc<'tools'>) {
  const passes = (await unusedPasses(ctx)).filter(({ toolId }) => toolId === tool._id);
  const rows = await Promise.all(
    passes.map(async ({ _creationTime, requestId, personId, openedBy, label }) => {
      const person = await ctx.db.get('people', personId);
      const by = await nameOf(ctx, openedBy);
      return person && { requestId, person: personCard(person), label, openedBy: by, openedAt: _creationTime };
    }),
  );
  return rows.filter((row) => row !== null);
}

export async function dropPass(ctx: MutationCtx, { _id, requestId }: Doc<'passes'>) {
  await ctx.db.delete('passes', _id);
  await ctx.db.patch('requests', requestId, { agentToldAt: undefined });
}

export async function endPass(ctx: MutationCtx, pass: Doc<'passes'>, because: string) {
  if (pass.usedAt !== undefined) return await ctx.db.patch('passes', pass._id, { input: '' });
  const { personId, toolId, actionId } = pass;
  const action = await ctx.db.get('actions', actionId);
  await dropPass(ctx, pass);
  const detail = `“${action?.title}” was allowed once and not used. It ended because ${because}`;
  await log(ctx, { kind: 'access.closed', personId, toolId, detail });
}

async function heldBy(ctx: QueryCtx, { personId, toolId }: Doc<'passes'>) {
  const person = await ctx.db.get('people', personId);
  return person && levelIn((await accessOf(ctx, person)).get(toolId));
}

export async function endingLostPasses(
  ctx: MutationCtx,
  change: () => Promise<void>,
  isAffected: (pass: Doc<'passes'>) => boolean = () => true,
) {
  const justUsed = await ctx.db
    .query('passes')
    .withIndex('by_use', (q) => q.gt('usedAt', Date.now() - LOOK_UP_MS))
    .take(MAX_LIVE);
  const passes = [...(await unusedPasses(ctx)), ...justUsed].filter(isAffected);
  const before = await Promise.all(passes.map((pass) => heldBy(ctx, pass)));
  await change();
  for (const [index, pass] of passes.entries()) {
    const held = before[index];
    if (held && !covers(await heldBy(ctx, pass), held)) await endPass(ctx, pass, 'the access was closed');
  }
}
