import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { waitingSearches, waitingViews } from './lib/guardian';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { loadSettings, saveSettings } from './lib/settings';
import { tell } from './lib/tell';
import { log, requirePerson } from './lib/viewer';

const ask = v.union(
  v.object({ kind: v.literal('record'), id: v.id('recordViews') }),
  v.object({ kind: v.literal('search'), id: v.id('toolSearches') }),
  v.object({ kind: v.literal('end') }),
);

export const waiting = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const { recordGuardianId, guardianEnd } = await loadSettings(ctx);
    if (recordGuardianId !== person._id) return null;
    const records = (await waitingViews(ctx)).map(async ({ _id, _creationTime, viewerId, personId, reason }) => ({
      ask: { kind: 'record' as const, id: _id },
      at: _creationTime,
      by: await nameOf(ctx, viewerId),
      wish: `open the record of ${await nameOf(ctx, personId)}`,
      reason,
      search: null,
    }));
    const searches = (await waitingSearches(ctx)).map(async (search) => ({
      ask: { kind: 'search' as const, id: search._id },
      at: search._creationTime,
      by: await nameOf(ctx, search.viewerId),
      wish: `search what happened in ${(await ctx.db.get('tools', search.toolId))?.name ?? 'a tool'}`,
      reason: search.reason,
      search: { words: search.words, from: search.from, to: search.to },
    }));
    const end = guardianEnd && {
      ask: { kind: 'end' as const },
      at: guardianEnd.at,
      by: await nameOf(ctx, guardianEnd.by),
      wish: 'end the rule that you agree before anyone opens a record',
      reason: null,
      search: null,
    };
    const asks = await Promise.all([...records, ...searches]);
    return [...(end ? [end] : []), ...asks].sort((a, b) => a.at - b.at);
  },
});

const GONE = 'This is already answered.';

type Answered = { askerId: Id<'people'>; what: string; path: string; personId?: Id<'people'>; toolId?: Id<'tools'> };

async function endRule(ctx: MutationCtx, agree: boolean): Promise<Answered> {
  const { guardianEnd } = await loadSettings(ctx);
  if (!guardianEnd) refuse(GONE);
  await saveSettings(ctx, { guardianEnd: undefined, ...(agree ? { recordGuardianId: undefined } : {}) });
  return { askerId: guardianEnd.by, what: 'end the rule that a second person agrees', path: '/settings' };
}

async function answerRecord(ctx: MutationCtx, id: Id<'recordViews'>, decision: { agreedBy?: Id<'people'> }) {
  const view = await ctx.db.get('recordViews', id);
  if (view?.status !== 'waiting' || view.agreedBy) refuse(GONE);
  await ctx.db.patch('recordViews', id, decision.agreedBy ? decision : { status: 'declined' });
  const { viewerId: askerId, personId } = view;
  return { askerId, personId, what: `open the record of ${await nameOf(ctx, personId)}`, path: `/activity/${id}` };
}

async function answerSearch(ctx: MutationCtx, id: Id<'toolSearches'>, decision: { agreedBy?: Id<'people'> }) {
  const search = await ctx.db.get('toolSearches', id);
  if (search?.status !== 'waiting' || search.agreedBy) refuse(GONE);
  await ctx.db.patch('toolSearches', id, decision.agreedBy ? decision : { status: 'declined' });
  const { viewerId: askerId, toolId } = search;
  const tool = await ctx.db.get('tools', toolId);
  return {
    askerId,
    toolId,
    what: `search what happened in ${tool?.name ?? 'a tool'}`,
    path: `/activity/search/${id}`,
  };
}

export const answer = mutation({
  args: { ask, agree: v.boolean() },
  handler: async (ctx, args) => {
    const guardian = await requirePerson(ctx);
    const { recordGuardianId } = await loadSettings(ctx);
    if (recordGuardianId !== guardian._id) refuse('Only the person named in the settings can answer this.');
    const decision = { agreedBy: args.agree ? guardian._id : undefined };
    const { askerId, what, path, ...about }: Answered =
      args.ask.kind === 'end'
        ? await endRule(ctx, args.agree)
        : args.ask.kind === 'record'
          ? await answerRecord(ctx, args.ask.id, decision)
          : await answerSearch(ctx, args.ask.id, decision);
    const asker = await ctx.db.get('people', askerId);
    const word = args.agree ? 'Agreed' : 'Did not agree';
    const detail = `${word} that ${asker?.name ?? 'someone'} may ${what}`;
    await log(ctx, { kind: 'record.answered', actorId: guardian._id, ...about, detail });
    if (asker?.status !== 'active') return;
    await tell(ctx, [asker], {
      subject: `${guardian.name} ${args.agree ? 'agreed' : 'did not agree'}`,
      lines: [`You wanted to ${what}. ${guardian.name} ${args.agree ? 'agreed' : 'did not agree'}.`],
      button: { label: args.agree ? 'Go on' : 'See it', path },
    });
  },
});
