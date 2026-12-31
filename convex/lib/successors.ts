import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Roster } from './access';
import { activePeople, grantsOn, levelsWith, peopleIn } from './access';
import { nameOf } from './present';
import { refuse } from './refuse';
import { tell } from './tell';
import { isLately, log } from './viewer';

const MAX_RUN = 500;

export const handover = v.object({
  tools: v.array(v.object({ id: v.id('tools'), next: v.id('people') })),
  groups: v.array(v.object({ id: v.id('groups'), next: v.id('people') })),
});

export async function ownedTools(ctx: QueryCtx, personId: Id<'people'>) {
  const tools = await ctx.db
    .query('tools')
    .withIndex('by_owner', (q) => q.eq('ownerId', personId))
    .take(MAX_RUN);
  return tools.filter(({ status }) => status !== 'removed');
}

export async function localGroups(ctx: QueryCtx) {
  const groups = await ctx.db
    .query('groups')
    .withIndex('by_status', (q) => q.eq('status', 'active'))
    .take(MAX_RUN);
  return groups.filter((group) => group.source === 'local');
}

export async function successorFinder(ctx: QueryCtx, admin: Doc<'people'>) {
  const people = await activePeople(ctx);
  const active = new Map(people.map((person) => [person._id, person]));
  const roster: Roster = { active: new Set(active.keys()), groups: new Map() };

  const choose = (candidates: Iterable<Id<'people'>>, leaver: Doc<'people'> | null) => {
    const standIn = leaver?.standIn && active.get(leaver.standIn.personId);
    const others = [...candidates].flatMap((id) => active.get(id) ?? []).filter((each) => each._id !== leaver?._id);
    const teammate = others.find((each) => each.team !== undefined && each.team === leaver?.team);
    const { _id: id, name } = standIn || teammate || others[0] || admin;
    return { id, name };
  };

  const forTool = async (tool: Doc<'tools'>, leaver: Doc<'people'> | null) => {
    const grants = (await grantsOn(ctx, tool._id)).filter(({ subject }) => subject.type !== 'everyone');
    const levels = await levelsWith(ctx, grants, roster);
    const able = [...levels].flatMap(([id, level]) => (level === 'change' ? [id] : []));
    return { id: tool._id, slug: tool.slug, name: tool.name, next: choose(able, leaver) };
  };

  const forGroup = async (group: Doc<'groups'>, leaver: Doc<'people'> | null) => {
    const members = await peopleIn(ctx, { type: 'group', id: group._id }, roster);
    return { id: group._id, name: group.name, next: choose(members, leaver) };
  };

  return { forTool, forGroup };
}

export async function handOver(ctx: MutationCtx, actor: Doc<'people'>, { tools, groups }: Infer<typeof handover>) {
  const given = new Map<Id<'people'>, string[]>();
  const taken = new Map<Id<'people'>, string[]>();
  const give = async (next: Id<'people'>, name: string) => {
    const person = await ctx.db.get('people', next);
    if (person?.status !== 'active') refuse('Choose someone who is active.');
    given.set(next, [...(given.get(next) ?? []), name]);
    return person.name;
  };
  for (const { id: toolId, next: ownerId } of tools) {
    const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
    if (tool.ownerId === ownerId) continue;
    const detail = `Owner: ${await nameOf(ctx, tool.ownerId)}, now ${await give(ownerId, tool.name)}`;
    const from = isLately(tool.handedOver?.at) ? tool.handedOver?.from : undefined;
    await ctx.db.patch('tools', toolId, { ownerId, handedOver: { from: from ?? tool.ownerId, at: Date.now() } });
    taken.set(tool.ownerId, [...(taken.get(tool.ownerId) ?? []), `${tool.name}: now ${await nameOf(ctx, ownerId)}`]);
    const between = { personId: ownerId, formerId: tool.ownerId };
    await log(ctx, { kind: 'tool.changed', actorId: actor._id, ...between, toolId, detail });
  }
  for (const { id: groupId, next: managerId } of groups) {
    const group = await ctx.db.get('groups', groupId);
    if (group?.source !== 'local' || group.status !== 'active') refuse('This group no longer exists.');
    if (group.managerId === managerId) continue;
    const detail = `Run by ${(await nameOf(ctx, group.managerId)) ?? 'nobody'}, now ${await give(managerId, group.name)}`;
    await ctx.db.patch('groups', groupId, { managerId });
    const between = { personId: managerId, formerId: group.managerId };
    await log(ctx, { kind: 'group.changed', actorId: actor._id, ...between, groupId, detail });
  }
  for (const [id, lines] of taken) {
    const person = await ctx.db.get('people', id);
    await tell(ctx, person?.status === 'active' && id !== actor._id ? [person] : [], {
      subject: 'Someone else runs your tools now',
      lines: [`${actor.name} changed who decides about these tools:`, ...lines, 'If that is not right, ask an admin.'],
      button: { label: 'See your tools', path: '/' },
    });
  }
  for (const [id, names] of given) {
    const person = await ctx.db.get('people', id);
    await tell(ctx, person && id !== actor._id ? [person] : [], {
      subject: `You run ${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ''} now`,
      lines: [
        `${actor.name} asked you to take over. From now on this is yours:`,
        ...names,
        'You decide who gets a tool and who is in a group.',
      ],
      button: { label: 'See your tools and groups', path: '/' },
    });
  }
}
