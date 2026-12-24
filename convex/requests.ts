import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { assertGrantable } from './grants';
import type { Level } from './lib/access';
import { covers, groupsOf, levelOn, newRoster, sameSubject, setGrant } from './lib/access';
import { levelWords } from './lib/describe';
import { nameOf, personCard, subjectCard } from './lib/present';
import { refuse } from './lib/refuse';
import { isOnlyAdmin, log, requirePerson, runsTool } from './lib/viewer';
import { level, subject } from './schema';
import { actionsOf } from './tools';

const MAX_REASON = 500;
const MAX_WAITING = 200;

export async function openRequest(
  ctx: MutationCtx,
  args: { person: Doc<'people'>; tool: Doc<'tools'>; level: Level; reason: string; agent?: string },
): Promise<Id<'requests'>> {
  const { person, tool } = args;
  if (tool.status !== 'active') refuse(`${tool.name} is not available right now.`);
  if (covers(await levelOn(ctx, person, tool), args.level)) refuse(`${tool.name} is already open for you.`);
  const why = args.reason.trim().slice(0, MAX_REASON);
  if (!why) refuse('Say what you need it for.');
  const waiting = await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id))
    .order('desc')
    .first();
  if (waiting?.status === 'waiting') {
    if (covers(waiting.level, args.level)) return waiting._id;
    await ctx.db.patch('requests', waiting._id, { level: args.level, reason: why, agent: args.agent });
    return waiting._id;
  }
  const requestId = await ctx.db.insert('requests', {
    personId: person._id,
    toolId: tool._id,
    level: args.level,
    reason: why,
    agent: args.agent,
    status: 'waiting',
    escalated: false,
  });
  await log(ctx, {
    kind: 'request.made',
    actorId: person._id,
    personId: person._id,
    toolId: tool._id,
    detail: `${person.name} asked to ${levelWords[args.level]}`,
  });
  await ctx.scheduler.runAfter(0, internal.notify.requestMade, { requestId });
  return requestId;
}

export const make = mutation({
  args: { toolId: v.id('tools'), level, reason: v.string() },
  handler: async (ctx, { toolId, ...args }) => {
    const person = await requirePerson(ctx);
    const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
    return await openRequest(ctx, { person, tool, ...args });
  },
});

export const withdraw = mutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }) => {
    const person = await requirePerson(ctx);
    const request = await ctx.db.get('requests', requestId);
    if (request?.personId !== person._id || request.status !== 'waiting') refuse('This request is already closed.');
    await ctx.db.patch('requests', requestId, { status: 'withdrawn', decidedAt: Date.now() });
    await log(ctx, {
      kind: 'request.withdrawn',
      actorId: person._id,
      toolId: request.toolId,
      detail: `${person.name} withdrew the request`,
    });
  },
});

async function waitingFor(ctx: QueryCtx, person: Doc<'people'>) {
  const all = person.isAdmin
    ? await ctx.db
        .query('requests')
        .withIndex('by_status', (q) => q.eq('status', 'waiting'))
        .take(MAX_WAITING)
    : [];
  const owned = await ctx.db
    .query('tools')
    .withIndex('by_owner', (q) => q.eq('ownerId', person._id))
    .take(MAX_WAITING);
  const mine = await Promise.all(
    owned.map((tool) =>
      ctx.db
        .query('requests')
        .withIndex('by_tool', (q) => q.eq('toolId', tool._id).eq('status', 'waiting'))
        .take(MAX_WAITING),
    ),
  );
  const ownedIds = new Set(owned.map((tool) => tool._id));
  const forOwner = mine.flat().filter((request) => request.personId !== person._id);
  const forAdmin = all.filter((request) => !ownedIds.has(request.toolId) && request.personId !== person._id);
  return { forOwner, forAdmin };
}

export const counts = query({
  args: {},
  handler: async (ctx) => {
    const { forOwner, forAdmin } = await waitingFor(ctx, await requirePerson(ctx));
    return { yours: forOwner.length + forAdmin.filter((request) => request.escalated).length, others: forAdmin.length };
  },
});

export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const { forOwner, forAdmin } = await waitingFor(ctx, await requirePerson(ctx));
    const card = async (request: Doc<'requests'>) => {
      const tool = await ctx.db.get('tools', request.toolId);
      return {
        id: request._id,
        person: (await nameOf(ctx, request.personId)) ?? '',
        tool: { slug: tool?.slug ?? '', name: tool?.name ?? '' },
        owner: await nameOf(ctx, tool?.ownerId),
        level: request.level,
        reason: request.reason,
        agent: request.agent ?? null,
        askedAt: request._creationTime,
        escalated: request.escalated,
      };
    };
    return { yours: await Promise.all(forOwner.map(card)), others: await Promise.all(forAdmin.map(card)) };
  },
});

export const get = query({
  args: { requestId: v.string() },
  handler: async (ctx, args) => {
    const viewer = await requirePerson(ctx);
    const requestId = ctx.db.normalizeId('requests', args.requestId);
    const request = requestId && (await ctx.db.get('requests', requestId));
    const tool = request && (await ctx.db.get('tools', request.toolId));
    const person = request && (await ctx.db.get('people', request.personId));
    if (!tool || !person) return null;
    const runs = runsTool(viewer, tool);
    if (!runs && viewer._id !== person._id) return null;
    const roster = await newRoster(ctx);
    const groups = tool.allowGroups ? await groupsOf(ctx, person._id) : [];
    const cards = await Promise.all(
      groups.map(async ({ group }) => ({
        ...(await subjectCard(ctx, { type: 'group', id: group._id }, roster)),
        manager: await nameOf(ctx, group.managerId),
      })),
    );
    const actions = (await actionsOf(ctx, tool._id)).filter((action) => action.enabled);
    const titles = (wanted: Level) => actions.filter((action) => action.level === wanted).map((action) => action.title);
    return {
      id: request._id,
      status: request.status,
      level: request.level,
      reason: request.reason,
      agent: request.agent ?? null,
      askedAt: request._creationTime,
      escalated: request.escalated,
      note: request.note ?? null,
      decidedBy: await nameOf(ctx, request.decidedBy),
      decidedAt: request.decidedAt ?? null,
      openedLevel: request.openedLevel ?? null,
      openedFor: request.openedFor ? await subjectCard(ctx, request.openedFor, roster) : null,
      person: personCard(person),
      tool: {
        id: tool._id,
        slug: tool.slug,
        name: tool.name,
        browser: tool.browser,
        account: tool.account ?? null,
        owner: await nameOf(ctx, tool.ownerId),
      },
      can: { look: titles('look'), change: titles('change') },
      groups: cards.sort((a, b) => a.size - b.size),
      isMine: viewer._id === person._id,
      canDecide: runs && (viewer._id !== person._id || (await isOnlyAdmin(ctx, viewer))),
    };
  },
});

export const decide = mutation({
  args: {
    requestId: v.id('requests'),
    decision: v.union(
      v.object({ type: v.literal('open'), subject, level }),
      v.object({ type: v.literal('decline'), note: v.string() }),
    ),
  },
  handler: async (ctx, { requestId, decision }) => {
    const actor = await requirePerson(ctx);
    const request = (await ctx.db.get('requests', requestId)) ?? refuse('This request no longer exists.');
    const tool = (await ctx.db.get('tools', request.toolId)) ?? refuse('This tool no longer exists.');
    const person = (await ctx.db.get('people', request.personId)) ?? refuse('This person no longer exists.');
    if (!runsTool(actor, tool)) refuse('Only the owner of this tool or an admin can decide.');
    if (actor._id === person._id && !(await isOnlyAdmin(ctx, actor))) refuse("You can't decide your own request.");
    if (request.status !== 'waiting') refuse('Someone already decided this request.');
    const decided = { decidedBy: actor._id, decidedAt: Date.now() };
    const entry = { actorId: actor._id, personId: person._id, toolId: tool._id };

    if (decision.type === 'decline') {
      const note = decision.note.trim().slice(0, MAX_REASON);
      if (!note) refuse(`Say what ${person.name} should do instead.`);
      await ctx.db.patch('requests', requestId, { status: 'declined', note, ...decided });
      await log(ctx, { kind: 'request.declined', ...entry, detail: `Declined for ${person.name}: ${note}` });
    } else {
      const who = decision.subject;
      const groups = (await groupsOf(ctx, person._id)).map(({ group }) => ({ type: 'group' as const, id: group._id }));
      const choices = [{ type: 'person' as const, id: person._id }, ...groups];
      if (!choices.some((choice) => sameSubject(choice, who))) refuse(`Choose ${person.name} or one of their groups.`);
      await assertGrantable(ctx, tool, who);
      await setGrant(ctx, { actor, toolId: tool._id, who, level: decision.level });
      await ctx.db.patch('requests', requestId, {
        status: 'approved',
        openedFor: who,
        openedLevel: decision.level,
        ...decided,
      });
      const { name } = await subjectCard(ctx, who, await newRoster(ctx));
      await log(ctx, {
        kind: 'request.approved',
        ...entry,
        groupId: who.type === 'group' ? who.id : undefined,
        detail: `Opened for ${name}: ${levelWords[decision.level]}`,
      });
    }
    await ctx.scheduler.runAfter(0, internal.notify.requestDecided, { requestId });
  },
});
