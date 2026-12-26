import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { groupGrew } from '../notify';
import type { Level, Roster } from './access';
import { covers, grantsFor, grantsOn, levelsWith, newRoster, peopleIn } from './access';
import { levelWords, peopleWords } from './describe';
import { allowSelfGain, closeAnswered, isCompany, requireSelfGain, waitingOf } from './openAccess';
import { refuse } from './refuse';
import { tellSharedGain } from './tell';
import { isOnlyAdmin, log } from './viewer';

export type Gain = { tool: Doc<'tools'>; level: Level; gainers: Id<'people'>[] };

export async function membershipOf(ctx: QueryCtx, groupId: Id<'groups'>, personId: Id<'people'>) {
  return await ctx.db
    .query('memberships')
    .withIndex('by_group', (q) => q.eq('groupId', groupId).eq('personId', personId))
    .unique();
}

export async function gainsFrom(
  ctx: QueryCtx,
  { group, people, roster }: { group: Doc<'groups'>; people: Id<'people'>[]; roster: Roster },
): Promise<Gain[]> {
  const gains: Gain[] = [];
  for (const { toolId, level } of await grantsFor(ctx, { type: 'group', id: group._id })) {
    const tool = await ctx.db.get('tools', toolId);
    if (!tool) continue;
    const held = await levelsWith(ctx, await grantsOn(ctx, toolId), roster);
    const gainers = people.filter((id) => !covers(held.get(id) ?? null, level));
    if (gainers.length > 0) gains.push({ tool, level, gainers });
  }
  return gains;
}

async function noteOwnGain(
  ctx: MutationCtx,
  { actor, group, gains, how }: { actor: Doc<'people'>; group: Doc<'groups'>; gains: Gain[]; how: 'alone' | 'shared' },
) {
  for (const { tool, level } of gains) {
    const detail =
      how === 'alone'
        ? `${actor.name} opened this for themselves through ${group.name}, as the only admin: ${levelWords[level]}`
        : `${actor.name} added people to ${group.name} and got this too: ${levelWords[level]}`;
    await log(ctx, { kind: 'access.opened', actorId: actor._id, personId: actor._id, toolId: tool._id, detail });
    if (how === 'shared') await tellSharedGain(ctx, { actor, tool, detail, isOwnerTold: true });
  }
}

const ownersOf = (gains: Gain[], actor: Doc<'people'>) =>
  [...new Set(gains.map(({ tool }) => tool.ownerId))].filter((id) => id !== actor._id);

export async function joinGroup(
  ctx: MutationCtx,
  { actor, group, people }: { actor: Doc<'people'>; group: Doc<'groups'>; people: Doc<'people'>[] },
) {
  const joining: Doc<'people'>[] = [];
  for (const person of people) {
    if (person.status !== 'active') refuse(`${person.name} is no longer active.`);
    if (!(await membershipOf(ctx, group._id, person._id))) joining.push(person);
  }
  if (joining.length === 0) return joining;
  const gains = await gainsFrom(ctx, {
    group,
    people: joining.map(({ _id }) => _id),
    roster: await newRoster(ctx),
  });
  const own = gains.filter(({ gainers }) => gainers.includes(actor._id));
  if (own.length > 0) {
    await allowSelfGain(ctx, actor);
    await noteOwnGain(ctx, { actor, group, gains: own, how: 'alone' });
  }
  for (const { _id: personId, name } of joining) {
    await ctx.db.insert('memberships', { groupId: group._id, personId });
    const detail = `Added ${name} to ${group.name}`;
    await log(ctx, { kind: 'group.joined', actorId: actor._id, groupId: group._id, personId, detail });
  }
  const added = joining.length === 1 ? joining[0].name : peopleWords(joining.length);
  await groupGrew(ctx, { group, actor, added, ownerIds: ownersOf(gains, actor) });
  for (const { _id } of joining) await closeAnswered(ctx, await waitingOf(ctx, _id), actor._id);
  return joining;
}

export async function noteOwnGainByIncluding(
  ctx: MutationCtx,
  { actor, group, inner }: { actor: Doc<'people'>; group: Doc<'groups'>; inner: Doc<'groups'> },
) {
  const roster = await newRoster(ctx);
  const who = { type: 'group' as const, id: inner._id };
  if (!(await peopleIn(ctx, who, roster)).has(actor._id)) return;
  const gains = await gainsFrom(ctx, { group, people: [actor._id], roster });
  if (gains.length === 0) return;
  await noteOwnGain(ctx, { actor, group, gains, how: await requireSelfGain(ctx, actor, who) });
}

export async function keepCompany(ctx: MutationCtx, actor: Doc<'people'>, group: Doc<'groups'>) {
  if (await isOnlyAdmin(ctx, actor)) return;
  const who = { type: 'group' as const, id: group._id };
  const left = await peopleIn(ctx, who, await newRoster(ctx));
  if (!left.has(actor._id) || (await isCompany(ctx, left))) return;
  const opened = (await grantsFor(ctx, who)).find((grant) => grant.selfApproved && grant.openedBy === actor._id);
  if (!opened) return;
  const tool = await ctx.db.get('tools', opened.toolId);
  refuse(`You opened ${tool?.name ?? 'a tool'} for this group and got it too, so you can't empty it. Leave it first.`);
}
