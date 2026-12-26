import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { changeGrant } from './grants';
import type { Level, Subject } from './lib/access';
import { covers, grantsFor, grantsOn, levelsWith, newRoster, peopleIn, sameSubject } from './lib/access';
import { PILOT } from './lib/counts';
import { decisionWords, plural } from './lib/describe';
import { finishedCard, PILOT_TOOLS, pilotFacts, runningPilot } from './lib/pilot';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import type { Settings } from './lib/settings';
import { loadSettings, saveSettings } from './lib/settings';
import { log, requireAdmin } from './lib/viewer';
import { level, pilotDecision } from './schema';
import { visibleTools } from './tools';

const MAX_WORDS = 300;
const MAX_COUNTED = 5000;

type Opened = NonNullable<NonNullable<Settings['pilot']>['opened']>;

async function untouched(ctx: QueryCtx, opened: Opened) {
  const found = await Promise.all(
    opened.map(async ({ grantId, toolId, before, set }) => {
      const grant = await ctx.db.get('grants', grantId);
      const tool = await ctx.db.get('tools', toolId);
      if (!grant || !tool || covers(before, grant.level)) return null;
      const isAsSet = !set || (grant.level === set.level && grant.openedBy === set.by);
      return isAsSet ? { grant, tool, before } : null;
    }),
  );
  return found.filter((each) => each !== null);
}

async function wouldClose(ctx: QueryCtx, opened: Opened) {
  const roster = await newRoster(ctx);
  return await Promise.all(
    (await untouched(ctx, opened)).map(async ({ grant, tool, before }) => {
      const grants = await grantsOn(ctx, tool._id);
      const others = grants.filter(({ _id }) => _id !== grant._id);
      const after = await levelsWith(ctx, before ? [...others, { ...grant, level: before }] : others, roster);
      const losing = [...(await levelsWith(ctx, grants, roster))].filter(
        ([id, held]) => !covers(after.get(id) ?? null, held),
      );
      return { slug: tool.slug, name: tool.name, before, people: losing.length };
    }),
  );
}

export const running = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    await requireAdmin(ctx);
    const pilot = await runningPilot(ctx, now);
    return pilot && { ...pilot, wouldClose: await wouldClose(ctx, (await loadSettings(ctx)).pilot?.opened ?? []) };
  },
});

export const finished = query({
  args: { pilotId: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const pilotId = ctx.db.normalizeId('pilots', args.pilotId);
    const pilot = pilotId && (await ctx.db.get('pilots', pilotId));
    return pilot && (await finishedCard(ctx, pilot));
  },
});

export const choices = query({
  args: { groupId: v.id('groups') },
  handler: async (ctx, { groupId }) => {
    await requireAdmin(ctx);
    const group: Subject = { type: 'group', id: groupId };
    const roster = await newRoster(ctx);
    const members = [...(await peopleIn(ctx, group, roster))];
    const rows = (await visibleTools(ctx))
      .filter((tool) => tool.allowGroups)
      .map(async (tool) => {
        const grants = await grantsOn(ctx, tool._id);
        const levels = await levelsWith(ctx, grants, roster);
        const levelFor = (who: Subject) => grants.find((grant) => sameSubject(grant.subject, who))?.level ?? null;
        const count = (held: Level) => members.filter((id) => levels.get(id) === held).length;
        return {
          id: tool._id,
          slug: tool.slug,
          name: tool.name,
          owner: await nameOf(ctx, tool.ownerId),
          everyone: levelFor({ type: 'everyone' }),
          group: levelFor(group),
          change: count('change'),
          look: count('look'),
        };
      });
    return (await Promise.all(rows)).sort((a, b) => a.name.localeCompare(b.name));
  },
});

async function levelsFor(ctx: QueryCtx, who: Subject) {
  return new Map((await grantsFor(ctx, who)).map((grant) => [grant.toolId, grant.level]));
}

async function openFor(
  ctx: MutationCtx,
  { by, groupId, toolIds, wanted }: { by: Id<'people'>; groupId: Id<'groups'>; toolIds: Id<'tools'>[]; wanted: Level },
) {
  const subject = { type: 'group' as const, id: groupId };
  const held = await levelsFor(ctx, subject);
  const everyones = await levelsFor(ctx, { type: 'everyone' });
  const missing = toolIds.filter(
    (toolId) => ![held, everyones].some((levels) => covers(levels.get(toolId) ?? null, wanted)),
  );
  for (const toolId of missing) await changeGrant(ctx, { toolId, subject, level: wanted });
  return (await grantsFor(ctx, subject)).flatMap(({ _id: grantId, toolId }) =>
    missing.includes(toolId) ? [{ grantId, toolId, before: held.get(toolId) ?? null, set: { level: wanted, by } }] : [],
  );
}

async function forgetCounts(ctx: MutationCtx) {
  const counts = await ctx.db
    .query('counts')
    .withIndex('by_month', (q) => q.eq('month', PILOT))
    .take(MAX_COUNTED);
  const seen = await ctx.db
    .query('monthSeen')
    .withIndex('by_month', (q) => q.eq('month', PILOT))
    .take(MAX_COUNTED);
  for (const { _id } of counts) await ctx.db.delete('counts', _id);
  for (const { _id } of seen) await ctx.db.delete('monthSeen', _id);
}

export const start = mutation({
  args: { groupId: v.id('groups'), toolIds: v.array(v.id('tools')), level },
  handler: async (ctx, { groupId, toolIds, level: wanted }) => {
    const admin = await requireAdmin(ctx);
    if ((await loadSettings(ctx)).pilot) refuse('A pilot is running already. End it first.');
    const group = await ctx.db.get('groups', groupId);
    if (group?.status !== 'active') refuse('Choose a group.');
    const chosen = [...new Set(toolIds)];
    if (chosen.length === 0 || chosen.length > PILOT_TOOLS) refuse(`Choose one to ${PILOT_TOOLS} tools.`);
    const opened = await openFor(ctx, { by: admin._id, groupId, toolIds: chosen, wanted });
    await forgetCounts(ctx);
    await saveSettings(ctx, { pilot: { groupId, toolIds: chosen, startedAt: Date.now(), opened } });
    const detail = `Started a pilot with ${group.name} and ${plural(chosen.length, 'tool', 'tools')}`;
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, groupId, detail });
  },
});

export const end = mutation({
  args: { decision: pilotDecision, words: v.string(), close: v.boolean() },
  handler: async (ctx, { decision, close, ...args }): Promise<Id<'pilots'>> => {
    const admin = await requireAdmin(ctx);
    const { pilot } = await loadSettings(ctx);
    if (!pilot) refuse('This pilot has already ended.');
    const words = args.words.trim().slice(0, MAX_WORDS) || refuse('Say why, in one sentence.');
    const facts = await pilotFacts(ctx, pilot);
    const closing = decision === 'stop' && close ? await untouched(ctx, pilot.opened ?? []) : [];
    for (const { grant, before } of closing) {
      const { toolId, subject } = grant;
      await changeGrant(ctx, { toolId, subject, level: before, why: 'as before the pilot' });
    }
    await saveSettings(ctx, { pilot: undefined });
    await forgetCounts(ctx);
    const detail = `Ended the pilot with ${facts.groupName}: ${decisionWords[decision]}`;
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, groupId: pilot.groupId, detail });
    const closed = closing.map(({ tool }) => tool.name);
    return await ctx.db.insert('pilots', {
      ...facts,
      endedAt: Date.now(),
      endedBy: admin._id,
      decision,
      words,
      closed,
    });
  },
});
