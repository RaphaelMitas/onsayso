import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { activePeople, grantsFor, newRoster, peopleIn } from './lib/access';
import { countsOf, endingsIn, enoughDid, halfAnsweredWithin, reached } from './lib/counts';
import { plural } from './lib/describe';
import { showsNumbers, usageIn } from './lib/months';
import { stuckRequests, withoutOwner } from './lib/oversight';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import type { Settings } from './lib/settings';
import { loadSettings, saveSettings } from './lib/settings';
import { MIN_PEOPLE_FOR_DETAILS, monthOf } from './lib/usage';
import { log, requireAdmin } from './lib/viewer';
import type { eventKind } from './schema';

const DAY = 24 * 60 * 60_000;
const WEEK = 7 * DAY;
const INVITED_LONG_AGO = 3 * DAY;
const MAX_ROWS = 1000;
const MAX_WISHES = 200;
const MAX_AGENTS = 20;
export const PILOT_DAYS = 30;
export const PILOT_TOOLS = 3;

type Topic = 'opened' | 'closed' | 'asked' | 'answered' | 'groups' | 'tools' | 'people' | 'records' | 'settings';

const topicOf = {
  'access.opened': 'opened',
  'pass.given': 'opened',
  'access.closed': 'closed',
  'request.made': 'asked',
  'request.withdrawn': 'asked',
  'request.changed': 'asked',
  'request.approved': 'answered',
  'request.declined': 'answered',
  'group.created': 'groups',
  'group.changed': 'groups',
  'group.removed': 'groups',
  'group.joined': 'groups',
  'group.left': 'groups',
  'tool.added': 'tools',
  'tool.changed': 'tools',
  'connector.changed': 'tools',
  'person.changed': 'people',
  'agent.disconnected': 'people',
  'agent.looped': 'people',
  'key.created': 'people',
  'key.revoked': 'people',
  'standin.changed': 'people',
  'record.opened': 'records',
  'record.asked': 'records',
  'record.answered': 'records',
  'settings.changed': 'settings',
  'agents.paused': 'settings',
  'agents.resumed': 'settings',
  'wish.made': 'asked',
  'wish.answered': 'answered',
} satisfies Record<Infer<typeof eventKind>, Topic>;

async function invitedButAbsent(ctx: QueryCtx, now: number) {
  const people = await ctx.db
    .query('people')
    .withIndex('by_subject', (q) => q.eq('subject', undefined).lt('_creationTime', now - INVITED_LONG_AGO))
    .take(MAX_ROWS);
  return people.filter((person) => person.status === 'active' && person.directoryUserId === undefined);
}

async function changedSince(ctx: QueryCtx, since: number) {
  const events = await ctx.db
    .query('events')
    .withIndex('by_creation_time', (q) => q.gt('_creationTime', since))
    .order('desc')
    .take(MAX_ROWS);
  const topics = new Map<Topic, { latest: Doc<'events'>; count: number }>();
  for (const event of events) {
    const topic = topicOf[event.kind];
    const known = topics.get(topic);
    topics.set(topic, { latest: known?.latest ?? event, count: (known?.count ?? 0) + 1 });
  }
  return await Promise.all(
    [...topics].map(async ([topic, { latest, count }]) => ({
      topic,
      count,
      latest: topic === 'records' ? null : latest.detail,
      about: latest.toolId
        ? ((await ctx.db.get('tools', latest.toolId))?.name ?? null)
        : topic === 'people'
          ? await nameOf(ctx, latest.personId)
          : null,
    })),
  );
}

async function pilotState(ctx: QueryCtx, { groupId, toolIds, startedAt }: NonNullable<Settings['pilot']>, now: number) {
  const group = await ctx.db.get('groups', groupId);
  const tools = (await Promise.all(toolIds.map((id) => ctx.db.get('tools', id)))).filter((tool) => tool !== null);
  const members = await peopleIn(ctx, { type: 'group', id: groupId }, await newRoster(ctx));
  const connected = await Promise.all(
    [...members].map(async (personId) => {
      const apps = await ctx.db
        .query('agentsSeen')
        .withIndex('by_person', (q) => q.eq('personId', personId))
        .take(MAX_AGENTS);
      return apps.some((app) => app.lastUsedAt >= startedAt);
    }),
  );
  const count = connected.filter(Boolean).length;
  const rows = (await usageIn(ctx, monthOf(now))).filter((row) => toolIds.includes(row.toolId) && showsNumbers(row));
  return {
    group: { id: groupId, name: group?.name ?? 'Removed group', size: members.size },
    tools: tools.map(({ slug, name }) => ({ slug, name })),
    day: Math.max(1, Math.ceil((now - startedAt) / DAY)),
    days: PILOT_DAYS,
    connected: reached(count, members.size),
    uses: rows.length > 0 ? rows.reduce((sum, row) => sum + row.uses, 0) : null,
  };
}

export const week = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    await requireAdmin(ctx);
    const settings = await loadSettings(ctx);
    const ownerless = await withoutOwner(ctx);
    const invited = await invitedButAbsent(ctx, now);
    const wishes = await ctx.db
      .query('wishes')
      .withIndex('by_status', (q) => q.eq('status', 'waiting'))
      .take(MAX_WISHES);
    const month = monthOf(now);
    const counts = await countsOf(ctx, month);
    const usage = (await usageIn(ctx, month)).filter(showsNumbers);
    return {
      minPeople: MIN_PEOPLE_FOR_DETAILS,
      month,
      needs: {
        stuckRequests: await stuckRequests(ctx),
        tools: ownerless.tools.map(({ slug, name }) => ({ slug, name })),
        groups: ownerless.groups.map(({ _id, name }) => ({ id: _id, name })),
        invited: invited.map(({ _id, name }) => ({ id: _id, name })),
        directory: settings.directoryError ?? null,
        wishes: wishes.length,
        agentsPaused: settings.agentsPaused?.reason ?? null,
      },
      changed: await changedSince(ctx, now - WEEK),
      numbers: {
        people: reached(counts.get('people.agent'), (await activePeople(ctx)).length),
        uses: enoughDid(counts, 'use') && usage.length > 0 ? usage.reduce((sum, row) => sum + row.uses, 0) : null,
        answered: halfAnsweredWithin([counts]),
        changes: endingsIn([counts]),
      },
      pilot: settings.pilot ? await pilotState(ctx, settings.pilot, now) : null,
    };
  },
});

export const startPilot = mutation({
  args: { groupId: v.id('groups'), toolIds: v.array(v.id('tools')) },
  handler: async (ctx, { groupId, toolIds }) => {
    const admin = await requireAdmin(ctx);
    const group = await ctx.db.get('groups', groupId);
    if (group?.status !== 'active') refuse('Choose a group.');
    const chosen = [...new Set(toolIds)];
    if (chosen.length === 0 || chosen.length > PILOT_TOOLS) refuse(`Choose one to ${PILOT_TOOLS} tools.`);
    const open = new Set((await grantsFor(ctx, { type: 'group', id: groupId })).map((grant) => grant.toolId));
    if (chosen.some((id) => !open.has(id))) refuse(`Open these tools for ${group.name} first.`);
    await saveSettings(ctx, { pilot: { groupId, toolIds: chosen, startedAt: Date.now() } });
    const detail = `Started a pilot with ${group.name} and ${plural(chosen.length, 'tool', 'tools')}`;
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, groupId, detail });
  },
});

export const endPilot = mutation({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    if (!(await loadSettings(ctx)).pilot) return;
    await saveSettings(ctx, { pilot: undefined });
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, detail: 'Ended the pilot. The tools stay open.' });
  },
});
