import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { query } from './_generated/server';
import { MAX_SCANNED } from './changes';
import { activePeople } from './lib/access';
import { countsOf, endingsIn, enoughDid, halfAnsweredWithin, reached } from './lib/counts';
import { showsNumbers, usageIn } from './lib/months';
import { stuckRequests, withoutOwner } from './lib/oversight';
import { nameOf } from './lib/present';
import { finishedPilots, runningPilot } from './lib/pilot';
import { loadSettings } from './lib/settings';
import type { Topic } from './lib/topics';
import { topicOf } from './lib/topics';
import { MIN_PEOPLE_FOR_DETAILS, monthOf } from './lib/usage';
import { requireAdmin } from './lib/viewer';

const DAY = 24 * 60 * 60_000;
const INVITED_LONG_AGO = 3 * DAY;
const MAX_ROWS = 1000;
const MAX_WISHES = 200;

async function invitedButAbsent(ctx: QueryCtx, now: number) {
  const people = await ctx.db
    .query('people')
    .withIndex('by_subject', (q) => q.eq('subject', undefined).lt('_creationTime', now - INVITED_LONG_AGO))
    .take(MAX_ROWS);
  return people.filter((person) => person.status === 'active' && person.directoryUserId === undefined);
}

async function eventsSince(ctx: QueryCtx, since: number) {
  return await ctx.db
    .query('events')
    .withIndex('by_creation_time', (q) => q.gte('_creationTime', since))
    .order('desc')
    .take(MAX_SCANNED);
}

async function looped(ctx: QueryCtx, events: Doc<'events'>[]) {
  return await Promise.all(
    events.flatMap(({ _id: id, kind, personId, detail }) =>
      kind === 'agent.looped' && personId
        ? [nameOf(ctx, personId).then((name) => ({ id, detail, person: { id: personId, name: name ?? '' } }))]
        : [],
    ),
  );
}

async function changesIn(ctx: QueryCtx, events: Doc<'events'>[]) {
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

export const week = query({
  args: { now: v.number(), since: v.number() },
  handler: async (ctx, { now, since }) => {
    await requireAdmin(ctx);
    const settings = await loadSettings(ctx);
    const ownerless = await withoutOwner(ctx);
    const invited = await invitedButAbsent(ctx, now);
    const wishes = await ctx.db
      .query('wishes')
      .withIndex('by_status', (q) => q.eq('status', 'waiting'))
      .take(MAX_WISHES);
    const events = await eventsSince(ctx, since);
    const month = monthOf(now);
    const counts = await countsOf(ctx, month);
    const usage = (await usageIn(ctx, month)).filter(showsNumbers);
    return {
      minPeople: MIN_PEOPLE_FOR_DETAILS,
      month,
      needs: {
        stuckRequests: await stuckRequests(ctx),
        looping: await looped(
          ctx,
          events.filter(({ _creationTime }) => _creationTime > now - DAY),
        ),
        tools: ownerless.tools.map(({ slug, name }) => ({ slug, name })),
        groups: ownerless.groups.map(({ _id, name }) => ({ id: _id, name })),
        invited: invited.map(({ _id, name }) => ({ id: _id, name })),
        directory: settings.directoryError ?? null,
        wishes: wishes.length,
        agentsPaused: settings.agentsPaused?.reason ?? null,
      },
      changed: await changesIn(ctx, events),
      numbers: {
        people: reached(counts.get('people.agent'), (await activePeople(ctx)).length),
        uses: enoughDid(counts, 'use') && usage.length > 0 ? usage.reduce((sum, row) => sum + row.uses, 0) : null,
        answered: halfAnsweredWithin([counts]),
        changes: endingsIn([counts]),
      },
      pilot: await runningPilot(ctx, now),
      finished: await finishedPilots(ctx),
    };
  },
});
