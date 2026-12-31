import type { Infer } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { actionCheck, agentChoice, level, subject } from '../schema';

export type Level = Infer<typeof level>;
export type Subject = Infer<typeof subject>;

export type Path = {
  grantId: Id<'grants'>;
  level: Level;
  subject: Subject;
  label: string;
  included?: string;
  openedBy: Id<'people'>;
  openedAt: number;
};

const MAX_PEOPLE = 5000;
const MAX_GROUPS_PER_PERSON = 300;
const MAX_GRANTS = 1000;

const rank = { look: 1, change: 2 } satisfies Record<Level, number>;

export function covers(held: Level | null, needed: Level) {
  return held !== null && rank[held] >= rank[needed];
}

function highest(levels: Level[]): Level | null {
  if (levels.includes('change')) return 'change';
  return levels.length > 0 ? 'look' : null;
}

export function modeOf(check: Infer<typeof actionCheck>, choice: Infer<typeof agentChoice> | undefined) {
  if (choice === 'never' || check === 'people') return 'never';
  if (check === 'always') return 'ask';
  if (check === 'limit') return choice ?? 'run';
  return choice ?? check;
}

export function ruleFor(args: {
  tool: Doc<'tools'>;
  action: Doc<'actions'>;
  held: Level | null;
  choice: Infer<typeof agentChoice> | undefined;
}) {
  const { tool, action, held, choice } = args;
  if (tool.status !== 'active') return 'unavailable';
  if (!action.enabled) return 'disabled';
  const mode = modeOf(action.check, choice);
  return mode === 'never' || covers(held, action.level) ? mode : 'locked';
}

export function sameSubject(a: Subject, b: Subject) {
  if (a.type === 'everyone' || b.type === 'everyone') return a.type === b.type;
  return a.type === b.type && a.id === b.id;
}

export async function groupsOf(ctx: QueryCtx, personId: Id<'people'>) {
  const memberships = await ctx.db
    .query('memberships')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_GROUPS_PER_PERSON);
  const found = new Map<Id<'groups'>, { group: Doc<'groups'>; included?: string }>();
  for (const { groupId } of memberships) {
    const group = await ctx.db.get('groups', groupId);
    if (group?.status === 'active') found.set(groupId, { group });
  }
  for (const { group: inner } of [...found.values()]) {
    if (inner.source !== 'directory') continue;
    const includes = await ctx.db
      .query('groupIncludes')
      .withIndex('by_included', (q) => q.eq('includedId', inner._id))
      .take(MAX_GROUPS_PER_PERSON);
    for (const { groupId } of includes) {
      const outer = await ctx.db.get('groups', groupId);
      if (outer?.status === 'active' && !found.has(groupId)) found.set(groupId, { group: outer, included: inner.name });
    }
  }
  return [...found.values()];
}

export async function accessOf(ctx: QueryCtx, person: Doc<'people'>): Promise<Map<Id<'tools'>, Path[]>> {
  const access = new Map<Id<'tools'>, Path[]>();
  if (person.status !== 'active') return access;
  const sources: { subject: Subject; label: string; included?: string }[] = [
    { subject: { type: 'everyone' }, label: 'Everyone' },
    { subject: { type: 'person', id: person._id }, label: person.name },
    ...(await groupsOf(ctx, person._id)).map(({ group, included }) => ({
      subject: { type: 'group' as const, id: group._id },
      label: group.name,
      included,
    })),
  ];
  for (const source of sources) {
    for (const grant of await grantsFor(ctx, source.subject)) {
      const path = {
        ...source,
        grantId: grant._id,
        level: grant.level,
        openedBy: grant.openedBy,
        openedAt: grant._creationTime,
      };
      access.set(grant.toolId, [...(access.get(grant.toolId) ?? []), path]);
    }
  }
  return access;
}

export function levelIn(paths: Path[] | undefined) {
  return highest((paths ?? []).map((path) => path.level));
}

export async function levelOn(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (tool.status !== 'active') return null;
  return levelIn((await accessOf(ctx, person)).get(tool._id));
}

export async function grantsFor(ctx: QueryCtx, who: Subject) {
  return await ctx.db
    .query('grants')
    .withIndex('by_subject', (q) => q.eq('subject', who))
    .take(MAX_GRANTS);
}

export async function grantOf(ctx: QueryCtx, toolId: Id<'tools'>, who: Subject) {
  return await ctx.db
    .query('grants')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId).eq('subject', who))
    .unique();
}

export async function grantsOn(ctx: QueryCtx, toolId: Id<'tools'>) {
  return await ctx.db
    .query('grants')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId))
    .take(MAX_GRANTS);
}

export async function activePeople(ctx: QueryCtx) {
  return await ctx.db
    .query('people')
    .withIndex('by_status', (q) => q.eq('status', 'active'))
    .take(MAX_PEOPLE);
}

export async function directMembers(ctx: QueryCtx, groupId: Id<'groups'>) {
  return await ctx.db
    .query('memberships')
    .withIndex('by_group', (q) => q.eq('groupId', groupId))
    .take(MAX_PEOPLE);
}

export async function includedGroups(ctx: QueryCtx, groupId: Id<'groups'>) {
  const rows = await ctx.db
    .query('groupIncludes')
    .withIndex('by_group', (q) => q.eq('groupId', groupId))
    .take(MAX_GROUPS_PER_PERSON);
  const groups = await Promise.all(rows.map((row) => ctx.db.get('groups', row.includedId)));
  return groups.filter((group) => group?.status === 'active').filter((group) => group !== null);
}

export type Roster = { active: Set<Id<'people'>>; groups: Map<Id<'groups'>, Set<Id<'people'>>> };

export async function newRoster(ctx: QueryCtx): Promise<Roster> {
  return { active: new Set((await activePeople(ctx)).map((person) => person._id)), groups: new Map() };
}

export async function peopleIn(ctx: QueryCtx, who: Subject, roster: Roster): Promise<Set<Id<'people'>>> {
  if (who.type === 'everyone') return roster.active;
  if (who.type === 'person') return new Set(roster.active.has(who.id) ? [who.id] : []);
  const known = roster.groups.get(who.id);
  if (known) return known;
  const group = await ctx.db.get('groups', who.id);
  const members = new Set<Id<'people'>>();
  if (group?.status === 'active') {
    const sources = [group._id, ...(await includedGroups(ctx, group._id)).map((inner) => inner._id)];
    for (const source of sources) {
      for (const { personId } of await directMembers(ctx, source)) {
        if (roster.active.has(personId)) members.add(personId);
      }
    }
  }
  roster.groups.set(who.id, members);
  return members;
}

export type GrantLike = { subject: Subject; level: Level };

export async function levelsWith(ctx: QueryCtx, grants: GrantLike[], roster: Roster) {
  const levels = new Map<Id<'people'>, Level>();
  for (const grant of grants) {
    for (const id of await peopleIn(ctx, grant.subject, roster)) {
      if (levels.get(id) !== 'change') levels.set(id, grant.level);
    }
  }
  return levels;
}
