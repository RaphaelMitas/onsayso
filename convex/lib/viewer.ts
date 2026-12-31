import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { spendPublicDemo } from './publicDemo';
import { refuse } from './refuse';

export const SETTLED_MS = 24 * 60 * 60_000;

export const isLately = (at = 0) => at > Date.now() - SETTLED_MS;

export async function currentPerson(ctx: QueryCtx): Promise<Doc<'people'> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const person = await ctx.db
    .query('people')
    .withIndex('by_subject', (q) => q.eq('subject', identity.subject))
    .unique();
  return person?.status === 'active' ? person : null;
}

export async function requirePerson(ctx: QueryCtx) {
  return (await currentPerson(ctx)) ?? refuse('Sign in first.');
}

export async function requireAdmin(ctx: QueryCtx) {
  const person = await requirePerson(ctx);
  return person.isAdmin ? person : refuse('Only admins can do this.');
}

export async function personWith(ctx: QueryCtx, email: string) {
  return await ctx.db
    .query('people')
    .withIndex('by_email', (q) => q.eq('email', email))
    .first();
}

export function runsTool(person: Doc<'people'>, tool: Doc<'tools'>) {
  return person.isAdmin || tool.ownerId === person._id;
}

export async function requireToolRunner(ctx: QueryCtx, toolId: Id<'tools'>) {
  const person = await requirePerson(ctx);
  const tool = await ctx.db.get('tools', toolId);
  if (!tool || tool.status === 'removed') refuse('This tool no longer exists.');
  if (!runsTool(person, tool)) refuse('Only the owner of this tool or an admin can do this.');
  return { person, tool };
}

export async function activeAdmins(ctx: QueryCtx) {
  return await ctx.db
    .query('people')
    .withIndex('by_admin', (q) => q.eq('isAdmin', true).eq('status', 'active'))
    .take(100);
}

export async function isOnlyAdmin(ctx: QueryCtx, person: Doc<'people'>) {
  return person.isAdmin && (await activeAdmins(ctx)).length === 1;
}

type Asked = { request: Pick<Doc<'requests'>, 'personId'>; tool: Doc<'tools'> };

export async function standInOf(ctx: QueryCtx, owner: Doc<'people'>) {
  if (!owner.standIn || owner.standIn.until <= Date.now()) return null;
  const standIn = await ctx.db.get('people', owner.standIn.personId);
  return standIn?.status === 'active' ? standIn : null;
}

export async function standsInFor(ctx: QueryCtx, person: Doc<'people'>, { request, tool }: Asked) {
  if (request.personId === person._id || request.personId === tool.ownerId) return null;
  const owner = await ctx.db.get('people', tool.ownerId);
  if (owner?.status !== 'active') return null;
  return (await standInOf(ctx, owner))?._id === person._id ? owner : null;
}

export async function canDecide(ctx: QueryCtx, person: Doc<'people'>, asked: Asked) {
  if (!runsTool(person, asked.tool)) return (await standsInFor(ctx, person, asked)) !== null;
  return person._id !== asked.request.personId || (await isOnlyAdmin(ctx, person));
}

export async function deciderOf(ctx: QueryCtx, { request, tool }: Asked) {
  const owner = await ctx.db.get('people', tool.ownerId);
  if (owner?.status !== 'active' || owner._id === request.personId) return null;
  const standIn = await standInOf(ctx, owner);
  return standIn && standIn._id !== request.personId
    ? { person: standIn, standsInFor: owner }
    : { person: owner, standsInFor: null };
}

export async function decidersOf(ctx: QueryCtx, asked: Asked, admins: Doc<'people'>[]) {
  const decider = await deciderOf(ctx, asked);
  const others = [asked.request.personId, decider?.person._id];
  return {
    decider: decider && { name: decider.person.name, standsInFor: decider.standsInFor?.name ?? null },
    admins: admins.filter(({ _id }) => !others.includes(_id)).map(({ name }) => name),
  };
}

export async function needsAdmin(ctx: QueryCtx, request: Doc<'requests'>, tool: Doc<'tools'>) {
  return request.escalated || (await deciderOf(ctx, { request, tool })) === null;
}

export type LogEntry = Omit<Doc<'events'>, '_id' | '_creationTime'>;

export async function log(ctx: MutationCtx, entry: LogEntry) {
  await spendPublicDemo(ctx, 'demoWrites');
  await ctx.db.insert('events', entry);
}
