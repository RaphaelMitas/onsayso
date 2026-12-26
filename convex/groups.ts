import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { grantsFor, groupsOf, includedGroups, newRoster, peopleIn } from './lib/access';
import { changed } from './lib/changeWords';
import { gainsFrom, joinGroup, keepCompany, membershipOf, noteOwnGainByIncluding } from './lib/membership';
import { closeAnswered, waitingOn } from './lib/openAccess';
import { endingLostPasses } from './lib/passes';
import { findPeople } from './lib/people';
import { nameOf, personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { handOver } from './lib/successors';
import { log, requirePerson } from './lib/viewer';
import { groupGrew } from './notify';

const MAX_GROUPS = 1000;
const MAX_JOINING = 100;
const MAX_FOUND = 10;

function manages(person: Doc<'people'>, group: Doc<'groups'>) {
  return group.source === 'local' && (person.isAdmin || group.managerId === person._id);
}

async function requireManaged(ctx: QueryCtx, groupId: Id<'groups'>) {
  const actor = await requirePerson(ctx);
  const group = await ctx.db.get('groups', groupId);
  if (group?.status !== 'active') refuse('This group no longer exists.');
  if (group.source === 'directory') refuse('This group comes from the company directory. Change it there.');
  if (!manages(actor, group)) refuse('Only the person who runs this group or an admin can do this.');
  return { actor, group };
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requirePerson(ctx);
    const mine = new Set((await groupsOf(ctx, viewer._id)).map(({ group }) => group._id));
    const roster = await newRoster(ctx);
    const groups = await ctx.db
      .query('groups')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .take(MAX_GROUPS);
    const rows = groups.map(async (group) => ({
      id: group._id,
      name: group.name,
      source: group.source,
      manager: await nameOf(ctx, group.managerId),
      size: (await peopleIn(ctx, { type: 'group', id: group._id }, roster)).size,
      isMember: mine.has(group._id),
    }));
    return (await Promise.all(rows)).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const get = query({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const viewer = await requirePerson(ctx);
    const groupId = ctx.db.normalizeId('groups', args.groupId);
    const group = groupId && (await ctx.db.get('groups', groupId));
    if (group?.status !== 'active') return null;
    const roster = await newRoster(ctx);
    const everyone = await peopleIn(ctx, { type: 'group', id: group._id }, roster);
    const members = await Promise.all(
      [...everyone].map(async (id) => {
        const person = await ctx.db.get('people', id);
        const direct = await membershipOf(ctx, group._id, id);
        return person && { ...personCard(person), isDirect: direct !== null, isManager: id === group.managerId };
      }),
    );
    const tools = await Promise.all(
      (await grantsFor(ctx, { type: 'group', id: group._id })).map(async (grant) => {
        const tool = await ctx.db.get('tools', grant.toolId);
        return tool?.status === 'active' ? { slug: tool.slug, name: tool.name, level: grant.level } : null;
      }),
    );
    return {
      id: group._id,
      name: group.name,
      source: group.source,
      manager: group.managerId ? { id: group.managerId, name: await nameOf(ctx, group.managerId) } : null,
      canManage: manages(viewer, group),
      members: members.filter((member) => member !== null).sort((a, b) => a.name.localeCompare(b.name)),
      included: await Promise.all(
        (await includedGroups(ctx, group._id)).map(async (inner) => ({
          id: inner._id,
          name: inner.name,
          size: (await peopleIn(ctx, { type: 'group', id: inner._id }, roster)).size,
        })),
      ),
      tools: tools.filter((tool) => tool !== null),
    };
  },
});

export const holding = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    await requirePerson(ctx);
    if (!text.trim()) return [];
    const namesIn = new Map<Id<'groups'>, string[]>();
    for (const person of await findPeople(ctx, { text, limit: MAX_FOUND })) {
      for (const { group } of await groupsOf(ctx, person._id)) {
        namesIn.set(group._id, [...(namesIn.get(group._id) ?? []), person.name]);
      }
    }
    return [...namesIn].map(([groupId, names]) => ({ groupId, names }));
  },
});

export const previewJoin = query({
  args: { groupId: v.id('groups'), personIds: v.array(v.id('people')) },
  handler: async (ctx, { groupId, personIds }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    const people = personIds.slice(0, MAX_JOINING);
    const gains = await gainsFrom(ctx, { group, people, roster: await newRoster(ctx) });
    return await Promise.all(
      gains.map(async ({ tool, level, gainers }) => ({
        slug: tool.slug,
        name: tool.name,
        level,
        owner: tool.ownerId === actor._id ? null : await nameOf(ctx, tool.ownerId),
        people: gainers.length,
      })),
    );
  },
});

export const create = mutation({
  args: { name: v.string(), isIn: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const person = await requirePerson(ctx);
    const name = args.name.trim();
    if (!name) refuse('Enter a name.');
    await refuseTakenName(ctx, name);
    const groupId = await ctx.db.insert('groups', { name, source: 'local', status: 'active', managerId: person._id });
    if (args.isIn ?? !person.isAdmin) await ctx.db.insert('memberships', { groupId, personId: person._id });
    await log(ctx, { kind: 'group.created', actorId: person._id, groupId, detail: `Made the group ${name}` });
    return groupId;
  },
});

async function refuseTakenName(ctx: MutationCtx, name: string, except?: Id<'groups'>) {
  const groups = await ctx.db
    .query('groups')
    .withIndex('by_status', (q) => q.eq('status', 'active'))
    .take(MAX_GROUPS);
  if (groups.some((group) => group._id !== except && group.name.toLowerCase() === name.toLowerCase())) {
    refuse('There is already a group with this name.');
  }
}

export const update = mutation({
  args: { groupId: v.id('groups'), name: v.optional(v.string()), managerId: v.optional(v.id('people')) },
  handler: async (ctx, { groupId, managerId, ...args }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    if (args.name !== undefined) {
      const name = args.name.trim() || refuse('Enter a name.');
      await refuseTakenName(ctx, name, groupId);
      await ctx.db.patch('groups', groupId, { name });
      for (const detail of changed('Name of a group', `“${group.name}”`, `“${name}”`)) {
        await log(ctx, { kind: 'group.changed', actorId: actor._id, groupId, detail });
      }
    }
    if (managerId) await handOver(ctx, actor, { tools: [], groups: [{ id: groupId, next: managerId }] });
  },
});

async function join(ctx: MutationCtx, groupId: Id<'groups'>, personIds: Id<'people'>[]) {
  if (personIds.length > MAX_JOINING) refuse(`Add at most ${MAX_JOINING} people at once.`);
  const { actor, group } = await requireManaged(ctx, groupId);
  const people = await Promise.all(
    [...new Set(personIds)].map(
      async (id) => (await ctx.db.get('people', id)) ?? refuse('One of these people no longer exists.'),
    ),
  );
  await joinGroup(ctx, { actor, group, people });
}

export const addMember = mutation({
  args: { groupId: v.id('groups'), personId: v.id('people') },
  handler: async (ctx, { groupId, personId }) => await join(ctx, groupId, [personId]),
});

export const addMembers = mutation({
  args: { groupId: v.id('groups'), personIds: v.array(v.id('people')) },
  handler: async (ctx, { groupId, personIds }) => await join(ctx, groupId, personIds),
});

export const removeMember = mutation({
  args: { groupId: v.id('groups'), personId: v.id('people') },
  handler: async (ctx, { groupId, personId }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    const existing = await membershipOf(ctx, groupId, personId);
    if (!existing) return { stillThrough: null };
    await endingLostPasses(
      ctx,
      async () => await ctx.db.delete('memberships', existing._id),
      (pass) => pass.personId === personId,
    );
    await keepCompany(ctx, actor, group);
    const name = await nameOf(ctx, personId);
    const detail = `Removed ${name} from ${group.name}`;
    await log(ctx, { kind: 'group.left', actorId: actor._id, groupId, personId, detail });
    const other = (await groupsOf(ctx, personId)).find((found) => found.group._id === groupId);
    return { stillThrough: other?.included ?? null };
  },
});

export const includeGroup = mutation({
  args: { groupId: v.id('groups'), includedId: v.id('groups'), include: v.boolean() },
  handler: async (ctx, { groupId, includedId, include }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    const inner = await ctx.db.get('groups', includedId);
    if (inner?.status !== 'active' || inner.source !== 'directory') {
      refuse('Only groups from the company directory can be added.');
    }
    const existing = await ctx.db
      .query('groupIncludes')
      .withIndex('by_group', (q) => q.eq('groupId', groupId).eq('includedId', includedId))
      .unique();
    if (include === (existing !== null)) return;
    if (existing) {
      await endingLostPasses(ctx, async () => await ctx.db.delete('groupIncludes', existing._id));
      await keepCompany(ctx, actor, group);
    } else {
      await noteOwnGainByIncluding(ctx, { actor, group, inner });
      await ctx.db.insert('groupIncludes', { groupId, includedId });
      const grants = await grantsFor(ctx, { type: 'group', id: groupId });
      const tools = await Promise.all(grants.map((grant) => ctx.db.get('tools', grant.toolId)));
      const ownerIds = [...new Set(tools.flatMap((tool) => (tool ? [tool.ownerId] : [])))].filter(
        (id) => id !== actor._id,
      );
      await groupGrew(ctx, { group, actor, added: `everyone in ${inner.name}`, ownerIds });
      for (const { toolId } of grants) await closeAnswered(ctx, await waitingOn(ctx, toolId), actor._id);
    }
    await log(ctx, {
      kind: include ? 'group.joined' : 'group.left',
      actorId: actor._id,
      groupId,
      detail: include
        ? `Added everyone in ${inner.name} to ${group.name}`
        : `Removed everyone in ${inner.name} from ${group.name}`,
    });
  },
});

export const remove = mutation({
  args: { groupId: v.id('groups') },
  handler: async (ctx, { groupId }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    await endingLostPasses(ctx, async () => {
      for (const grant of await grantsFor(ctx, { type: 'group', id: groupId })) {
        await ctx.db.delete('grants', grant._id);
      }
      await ctx.db.patch('groups', groupId, { status: 'archived' });
    });
    await log(ctx, { kind: 'group.removed', actorId: actor._id, groupId, detail: `Removed the group ${group.name}` });
  },
});
