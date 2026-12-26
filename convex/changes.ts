import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { query } from './_generated/server';
import { topic, topicOf } from './lib/topics';
import { requireAdmin, requirePerson } from './lib/viewer';

export const MAX_SCANNED = 5000;
const MAX_ABOUT_ME = 30;
export const CHANGES_PER_PAGE = 50;

type Period = { from: number; to: number };

async function eventsOf(
  ctx: QueryCtx,
  index: 'by_person' | 'by_actor',
  personId: Id<'people'>,
  { from, to }: Period,
  max: number,
) {
  const events = ctx.db.query('events');
  const found =
    index === 'by_person'
      ? events.withIndex(index, (q) => q.eq('personId', personId).gte('_creationTime', from).lt('_creationTime', to))
      : events.withIndex(index, (q) => q.eq('actorId', personId).gte('_creationTime', from).lt('_creationTime', to));
  return await found.order('desc').take(max);
}

async function withPerson(ctx: QueryCtx, personId: Id<'people'>, period: Period, max: number) {
  const about = await eventsOf(ctx, 'by_person', personId, period, max);
  const by = (await eventsOf(ctx, 'by_actor', personId, period, max)).filter((event) => event.personId !== personId);
  return [...about, ...by].sort((a, b) => b._creationTime - a._creationTime).slice(0, max);
}

function newCards(ctx: QueryCtx) {
  const names = new Map<string, Promise<{ name: string; slug?: string } | null>>();
  const once = (id: string, load: () => Promise<{ name: string; slug?: string } | null>) => {
    const known = names.get(id) ?? load();
    names.set(id, known);
    return known;
  };
  const personName = async (id: Id<'people'> | undefined) =>
    id ? ((await once(id, () => ctx.db.get('people', id)))?.name ?? 'Someone who left') : null;
  return async ({ _id, _creationTime, detail, actorId, personId, toolId, groupId }: Doc<'events'>) => {
    const tool = toolId ? await once(toolId, () => ctx.db.get('tools', toolId)) : null;
    const group = groupId ? await once(groupId, () => ctx.db.get('groups', groupId)) : null;
    return {
      id: _id,
      at: _creationTime,
      detail,
      actor: await personName(actorId),
      person: await personName(personId),
      tool: tool?.slug ? { slug: tool.slug, name: tool.name } : null,
      group: group?.name ?? null,
    };
  };
}

export const list = query({
  args: {
    from: v.number(),
    to: v.number(),
    personId: v.optional(v.id('people')),
    toolId: v.optional(v.id('tools')),
    topic: v.optional(topic),
    words: v.string(),
    page: v.union(v.number(), v.literal('all')),
  },
  handler: async (ctx, { from, to, personId, toolId, words, page, ...filter }) => {
    await requireAdmin(ctx);
    const scanned = personId
      ? (await withPerson(ctx, personId, { from, to }, MAX_SCANNED)).filter(
          (event) => !toolId || event.toolId === toolId,
        )
      : toolId
        ? await ctx.db
            .query('events')
            .withIndex('by_tool', (q) => q.eq('toolId', toolId).gte('_creationTime', from).lt('_creationTime', to))
            .order('desc')
            .take(MAX_SCANNED)
        : await ctx.db
            .query('events')
            .withIndex('by_creation_time', (q) => q.gte('_creationTime', from).lt('_creationTime', to))
            .order('desc')
            .take(MAX_SCANNED);
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
    const cardOf = newCards(ctx);
    const matches: Doc<'events'>[] = [];
    for (const event of scanned) {
      if (filter.topic && topicOf[event.kind] !== filter.topic) continue;
      if (wanted.length > 0) {
        const { detail, actor, person, group, tool } = await cardOf(event);
        const text = [detail, actor, person, group, tool?.name].join(' ').toLowerCase();
        if (!wanted.every((word) => text.includes(word))) continue;
      }
      matches.push(event);
    }
    const shown = page === 'all' ? matches : matches.slice((page - 1) * CHANGES_PER_PAGE, page * CHANGES_PER_PAGE);
    return {
      total: matches.length,
      pages: Math.ceil(matches.length / CHANGES_PER_PAGE),
      isCut: scanned.length === MAX_SCANNED,
      rows: await Promise.all(shown.map(cardOf)),
    };
  },
});

export const aboutMe = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const events = await withPerson(ctx, person._id, { from: 0, to: Number.MAX_SAFE_INTEGER }, MAX_ABOUT_ME);
    const isOwnSection = (event: Doc<'events'>) => event.kind === 'record.opened' && event.actorId !== person._id;
    return await Promise.all(events.filter((event) => !isOwnSection(event)).map(newCards(ctx)));
  },
});
