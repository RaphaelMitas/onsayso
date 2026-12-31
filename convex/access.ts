import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import type { Roster, Subject } from './lib/access';
import {
  accessOf,
  directMembers,
  grantsFor,
  grantsOn,
  groupsOf,
  includedGroups,
  levelIn,
  newRoster,
  peopleIn,
} from './lib/access';
import { withoutOwner as ownerless } from './lib/oversight';
import { onceOn } from './lib/passes';
import { nameOf, personCard, reason, subjectCard } from './lib/present';
import { refuse } from './lib/refuse';
import { handOver, handover, successorFinder } from './lib/successors';
import { isOthersTable } from './lib/tableWords';
import { requireAdmin, requirePerson, requireToolRunner, runsTool } from './lib/viewer';
import { subject } from './schema';
import { visibleTools } from './tools';

export const sheet = query({
  args: { subject },
  handler: async (ctx, { subject: who }) => {
    const viewer = await requirePerson(ctx);
    const direct = new Map((await grantsFor(ctx, who)).map((grant) => [grant.toolId, grant.level]));
    const tools = (await visibleTools(ctx)).filter(
      (tool) => runsTool(viewer, tool) && (!isOthersTable(tool, viewer) || direct.has(tool._id)),
    );
    const person = who.type === 'person' ? await ctx.db.get('people', who.id) : null;
    const everyone = new Map((await grantsFor(ctx, { type: 'everyone' })).map((grant) => [grant.toolId, grant.level]));
    const access = person ? await accessOf(ctx, person) : null;
    const rows = tools.map(async (tool) => {
      const everyoneLevel = everyone.get(tool._id);
      const elsewhere = access
        ? (access.get(tool._id) ?? [])
            .filter((path) => path.subject.type !== 'person')
            .map((path) => ({ name: path.label, level: path.level }))
        : who.type === 'group' && everyoneLevel
          ? [{ name: 'Everyone', level: everyoneLevel }]
          : [];
      return {
        toolId: tool._id,
        slug: tool.slug,
        name: tool.name,
        owner: await nameOf(ctx, tool.ownerId),
        allowGroups: tool.allowGroups,
        level: direct.get(tool._id) ?? null,
        elsewhere,
      };
    });
    return {
      ...(await subjectCard(ctx, who, await newRoster(ctx))),
      tools: (await Promise.all(rows)).sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

export const explain = query({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const viewer = await requirePerson(ctx);
    if (viewer._id !== personId) await requireAdmin(ctx);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const access = await accessOf(ctx, person);
    const tools = (await visibleTools(ctx)).filter((tool) => access.has(tool._id));
    return {
      person: personCard(person),
      groups: (await groupsOf(ctx, personId)).map(({ group, included }) => ({
        id: group._id,
        name: group.name,
        source: group.source,
        included: included ?? null,
      })),
      tools: await Promise.all(
        tools.map(async (tool) => {
          const paths = access.get(tool._id) ?? [];
          return {
            id: tool._id,
            slug: tool.slug,
            name: tool.name,
            level: levelIn(paths),
            reasons: await Promise.all(paths.map((path) => reason(ctx, path))),
          };
        }),
      ),
    };
  },
});

export const check = query({
  args: { toolId: v.id('tools'), personId: v.id('people') },
  handler: async (ctx, { toolId, personId }) => {
    const { tool } = await requireToolRunner(ctx, toolId);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const paths = (await accessOf(ctx, person)).get(toolId) ?? [];
    return {
      person: personCard(person),
      isPaused: person.status === 'suspended',
      isToolOn: tool.status === 'active',
      level: levelIn(paths),
      reasons: await Promise.all(paths.map((path) => reason(ctx, path))),
      once: (await onceOn(ctx, tool)).filter((each) => each.person.id === personId),
    };
  },
});

export const through = query({
  args: { grantId: v.id('grants') },
  handler: async (ctx, { grantId }) => {
    await requirePerson(ctx);
    const grant = await ctx.db.get('grants', grantId);
    if (!grant) return [];
    await requireToolRunner(ctx, grant.toolId);
    const people = await Promise.all(
      [...(await peopleIn(ctx, grant.subject, await newRoster(ctx)))].map((id) => ctx.db.get('people', id)),
    );
    return people
      .filter((person) => person !== null)
      .map(personCard)
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

async function joinedAt(ctx: QueryCtx, who: Subject, roster: Roster) {
  const since = new Map<Id<'people'>, number>();
  if (who.type !== 'group') return since;
  const inner = (await includedGroups(ctx, who.id)).map((group) => group._id);
  for (const groupId of [who.id, ...inner]) {
    for (const { personId, _creationTime } of await directMembers(ctx, groupId)) {
      if (roster.active.has(personId)) since.set(personId, Math.min(_creationTime, since.get(personId) ?? Infinity));
    }
  }
  return since;
}

export const everyPath = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const { tool } = await requireToolRunner(ctx, toolId);
    if (tool.status !== 'active') return [];
    const roster = await newRoster(ctx);
    const rows = [];
    for (const grant of await grantsOn(ctx, toolId)) {
      const { name } = await subjectCard(ctx, grant.subject, roster);
      const since = await joinedAt(ctx, grant.subject, roster);
      for (const id of await peopleIn(ctx, grant.subject, roster)) {
        const person = await ctx.db.get('people', id);
        if (!person) continue;
        rows.push({
          ...personCard(person),
          level: grant.level,
          through: grant.subject.type === 'person' ? null : name,
          since: Math.max(grant._creationTime, since.get(id) ?? 0),
        });
      }
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const withoutOwner = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    const { forTool, forGroup } = await successorFinder(ctx, admin);
    const { tools, groups } = await ownerless(ctx);
    return {
      tools: await Promise.all(
        tools.map(async (tool) => await forTool(tool, await ctx.db.get('people', tool.ownerId))),
      ),
      groups: await Promise.all(
        groups.map(
          async (group) => await forGroup(group, group.managerId ? await ctx.db.get('people', group.managerId) : null),
        ),
      ),
    };
  },
});

export const giveOwners = mutation({
  args: { handover },
  handler: async (ctx, args) => await handOver(ctx, await requireAdmin(ctx), args.handover),
});
