import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { callCard } from './activity';
import { askGuardian, askState, guardianFor, reasonFrom, VIEW_MS } from './lib/guardian';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { log, requirePerson, requireToolRunner, runsTool } from './lib/viewer';

const DAY = 24 * 60 * 60_000;
const MAX_WINDOW_MS = 7 * DAY + 2 * 60 * 60_000;
const MIN_WORDS = 3;
const MAX_WORDS = 100;
const MAX_SCANNED = 8000;
const MAX_SHOWN = 200;

async function searchOf(ctx: QueryCtx, viewer: Doc<'people'>, searchId: string) {
  const id = ctx.db.normalizeId('toolSearches', searchId);
  const search = id && (await ctx.db.get('toolSearches', id));
  const tool = search && (await ctx.db.get('tools', search.toolId));
  if (search?.viewerId !== viewer._id || search.status === 'closed' || !tool || !runsTool(viewer, tool)) return null;
  return { search, tool };
}

async function matching(ctx: QueryCtx, { toolId, from, to, words }: Doc<'toolSearches'>) {
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId).gte('_creationTime', from).lt('_creationTime', to))
    .order('desc')
    .take(MAX_SCANNED);
  const wanted = words.toLowerCase().split(/\s+/);
  const found = calls.filter(({ actionTitle, label, inputs }) => {
    const text = [actionTitle, label, inputs].join(' ').toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
  return { shown: found.slice(0, MAX_SHOWN), isCut: calls.length === MAX_SCANNED || found.length > MAX_SHOWN };
}

async function startSearch(ctx: MutationCtx, viewer: Doc<'people'>, search: Doc<'toolSearches'>) {
  const { shown, isCut } = await matching(ctx, search);
  const { _id: searchId, toolId, reason, words, agreedBy } = search;
  const openedAt = Date.now();
  await ctx.db.patch('toolSearches', searchId, {
    status: 'open',
    openedAt,
    isCut,
    callIds: shown.map((call) => call._id),
  });
  const people = new Set(shown.map((call) => call.personId));
  people.delete(viewer._id);
  for (const personId of people) {
    await ctx.db.insert('recordViews', {
      viewerId: viewer._id,
      personId,
      reason,
      open: false,
      searchId,
      agreedBy,
      openedAt,
    });
  }
  await log(ctx, {
    kind: 'record.opened',
    actorId: viewer._id,
    toolId,
    detail: `Searched what people did here for “${words}”: ${reason}`,
  });
  await ctx.scheduler.runAfter(VIEW_MS, internal.searches.close, { searchId });
}

export const open = mutation({
  args: { toolId: v.id('tools'), from: v.number(), to: v.number(), words: v.string(), reason: v.string() },
  handler: async (ctx, args) => {
    const { person: viewer, tool } = await requireToolRunner(ctx, args.toolId);
    const reason = reasonFrom(args.reason, 'Say why you need to look.');
    const words = args.words.trim().replace(/\s+/g, ' ').slice(0, MAX_WORDS);
    if (words.length < MIN_WORDS) refuse('Enter what to look for, for example a ride number.');
    const to = Math.min(args.to, Date.now());
    if (!(args.from < to)) refuse('Choose days that are not in the future.');
    if (to - args.from > MAX_WINDOW_MS) refuse('Choose at most 7 days.');
    const guardian = await guardianFor(ctx, viewer);
    const searchId = await ctx.db.insert('toolSearches', {
      viewerId: viewer._id,
      toolId: tool._id,
      from: args.from,
      to,
      words,
      reason,
      status: 'waiting',
    });
    const search = await ctx.db.get('toolSearches', searchId);
    if (!guardian && search) await startSearch(ctx, viewer, search);
    if (guardian) {
      const detail = `Asked ${guardian.name} to agree to a search of what people did here: ${reason}`;
      await log(ctx, { kind: 'record.asked', actorId: viewer._id, toolId: tool._id, detail });
      await askGuardian(ctx, guardian, viewer, `search what happened in ${tool.name}`);
    }
    return searchId;
  },
});

export const openAgreed = mutation({
  args: { searchId: v.id('toolSearches') },
  handler: async (ctx, { searchId }) => {
    const viewer = await requirePerson(ctx);
    const found = await searchOf(ctx, viewer, searchId);
    if (found?.search.status !== 'waiting' || !found.search.agreedBy) refuse('Nobody agreed to this yet.');
    await startSearch(ctx, viewer, found.search);
  },
});

export const close = internalMutation({
  args: { searchId: v.id('toolSearches') },
  handler: async (ctx, { searchId }) => {
    if (await ctx.db.get('toolSearches', searchId)) {
      await ctx.db.patch('toolSearches', searchId, { status: 'closed', callIds: undefined });
    }
  },
});

export const get = query({
  args: { searchId: v.string() },
  handler: async (ctx, { searchId }) => {
    const found = await searchOf(ctx, await requirePerson(ctx), searchId);
    if (!found) return null;
    const { search, tool } = found;
    const calls = await Promise.all((search.callIds ?? []).map((id) => ctx.db.get('calls', id)));
    const rows = calls
      .filter((call) => call !== null)
      .map(async (call) => ({ ...callCard(call), person: (await nameOf(ctx, call.personId)) ?? '' }));
    return {
      id: search._id,
      state: await askState(ctx, search),
      tool: { slug: tool.slug, name: tool.name },
      words: search.words,
      reason: search.reason,
      from: search.from,
      to: search.to,
      isCut: search.isCut === true,
      calls: await Promise.all(rows),
    };
  },
});
