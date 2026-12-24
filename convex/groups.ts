import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import type { Level } from './lib/access';
import {
  accessOf,
  allowSelfGain,
  covers,
  grantsFor,
  groupsOf,
  includedGroups,
  levelIn,
  newRoster,
  peopleIn,
} from './lib/access';
import { nameOf, personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { log, requirePerson } from './lib/viewer';

const MAX_GROUPS = 1000;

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

async function gainsFrom(ctx: QueryCtx, group: Doc<'groups'>, person: Doc<'people'>) {
  const access = await accessOf(ctx, person);
  const gains: { slug: string; name: string; owner: string | null; ownerId: Id<'people'>; level: Level }[] = [];
  for (const grant of await grantsFor(ctx, { type: 'group', id: group._id })) {
    const tool = await ctx.db.get('tools', grant.toolId);
    if (tool?.status !== 'active' || covers(levelIn(access.get(tool._id)), grant.level)) continue;
    gains.push({
      slug: tool.slug,
      name: tool.name,
      owner: await nameOf(ctx, tool.ownerId),
      ownerId: tool.ownerId,
      level: grant.level,
    });
  }
  return gains;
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
        const direct = await ctx.db
          .query('memberships')
          .withIndex('by_group', (q) => q.eq('groupId', group._id).eq('personId', id))
          .unique();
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

export const previewAdd = query({
  args: { groupId: v.id('groups'), personId: v.id('people') },
  handler: async (ctx, { groupId, personId }) => {
    const { group } = await requireManaged(ctx, groupId);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const gains = await gainsFrom(ctx, group, person);
    return {
      person: personCard(person),
      gains: gains.map(({ slug, name, owner, level }) => ({ slug, name, owner, level })),
    };
  },
});

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const person = await requirePerson(ctx);
    const name = args.name.trim();
    if (!name) refuse('Enter a name.');
    await refuseTakenName(ctx, name);
    const groupId = await ctx.db.insert('groups', { name, source: 'local', status: 'active', managerId: person._id });
    await ctx.db.insert('memberships', { groupId, personId: person._id });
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
  handler: async (ctx, { groupId, ...change }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    if (change.name !== undefined) {
      change.name = change.name.trim();
      if (!change.name) refuse('Enter a name.');
      await refuseTakenName(ctx, change.name, groupId);
    }
    if (change.managerId) {
      const next = await ctx.db.get('people', change.managerId);
      if (next?.status !== 'active') refuse('Choose someone who is active.');
      const members = await peopleIn(ctx, { type: 'group', id: groupId }, await newRoster(ctx));
      if (!members.has(change.managerId)) refuse(`Add ${next.name} to the group first.`);
    }
    await ctx.db.patch('groups', groupId, change);
    await log(ctx, { kind: 'group.changed', actorId: actor._id, groupId, detail: `Changed the group ${group.name}` });
  },
});

export const addMember = mutation({
  args: { groupId: v.id('groups'), personId: v.id('people') },
  handler: async (ctx, { groupId, personId }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') refuse('This person is no longer active.');
    const existing = await ctx.db
      .query('memberships')
      .withIndex('by_group', (q) => q.eq('groupId', groupId).eq('personId', personId))
      .unique();
    if (existing) return;
    const gains = await gainsFrom(ctx, group, person);
    if (actor._id === personId && gains.length > 0) await allowSelfGain(ctx, actor);
    await ctx.db.insert('memberships', { groupId, personId });
    await log(ctx, { kind: 'group.joined', actorId: actor._id, groupId, personId, detail: `Added ${person.name}` });
    const ownerIds = [...new Set(gains.map((gain) => gain.ownerId))].filter((id) => id !== actor._id);
    if (ownerIds.length > 0) {
      await ctx.scheduler.runAfter(0, internal.notify.groupGrew, {
        groupId,
        actorId: actor._id,
        added: person.name,
        ownerIds,
      });
    }
  },
});

export const removeMember = mutation({
  args: { groupId: v.id('groups'), personId: v.id('people') },
  handler: async (ctx, { groupId, personId }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    if (group.managerId === personId) refuse('Let someone else run this group first.');
    const existing = await ctx.db
      .query('memberships')
      .withIndex('by_group', (q) => q.eq('groupId', groupId).eq('personId', personId))
      .unique();
    if (!existing) return;
    await ctx.db.delete('memberships', existing._id);
    const name = await nameOf(ctx, personId);
    await log(ctx, { kind: 'group.left', actorId: actor._id, groupId, personId, detail: `Removed ${name}` });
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
    if (existing) await ctx.db.delete('groupIncludes', existing._id);
    else {
      const actorIsInside = (await peopleIn(ctx, { type: 'group', id: includedId }, await newRoster(ctx))).has(
        actor._id,
      );
      if (actorIsInside && (await gainsFrom(ctx, group, actor)).length > 0) await allowSelfGain(ctx, actor);
      await ctx.db.insert('groupIncludes', { groupId, includedId });
      const grants = await grantsFor(ctx, { type: 'group', id: groupId });
      const tools = await Promise.all(grants.map((grant) => ctx.db.get('tools', grant.toolId)));
      const ownerIds = [...new Set(tools.flatMap((tool) => (tool ? [tool.ownerId] : [])))].filter(
        (id) => id !== actor._id,
      );
      if (ownerIds.length > 0) {
        await ctx.scheduler.runAfter(0, internal.notify.groupGrew, {
          groupId,
          actorId: actor._id,
          added: `everyone in ${inner.name}`,
          ownerIds,
        });
      }
    }
    await log(ctx, {
      kind: include ? 'group.joined' : 'group.left',
      actorId: actor._id,
      groupId,
      detail: include ? `Added everyone in ${inner.name}` : `Removed everyone in ${inner.name}`,
    });
  },
});

export const remove = mutation({
  args: { groupId: v.id('groups') },
  handler: async (ctx, { groupId }) => {
    const { actor, group } = await requireManaged(ctx, groupId);
    await archiveGroup(ctx, groupId);
    await log(ctx, { kind: 'group.removed', actorId: actor._id, groupId, detail: `Removed the group ${group.name}` });
  },
});

export async function archiveGroup(ctx: MutationCtx, groupId: Id<'groups'>) {
  for (const grant of await grantsFor(ctx, { type: 'group', id: groupId })) await ctx.db.delete('grants', grant._id);
  await ctx.db.patch('groups', groupId, { status: 'archived', externalId: undefined });
}

export const directoryChoices = query({
  args: {},
  handler: async (ctx) => {
    await requirePerson(ctx);
    const groups = await ctx.db
      .query('groups')
      .withIndex('by_status', (q) => q.eq('status', 'active').eq('source', 'directory'))
      .take(MAX_GROUPS);
    return groups.map((group) => ({ id: group._id, name: group.name }));
  },
});
