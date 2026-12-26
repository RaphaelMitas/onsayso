import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { nameOf, personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { log, requireAdmin, requirePerson } from './lib/viewer';

const VIEW_MS = 30 * 60 * 1000;
const MAX_REASON = 300;
const MAX_OPENED = 50;

function callCard(call: Doc<'calls'>) {
  return {
    id: call._id,
    at: call._creationTime,
    tool: call.toolName,
    action: call.actionTitle,
    agent: call.agent,
    agentVerified: call.agentVerified,
    door: call.door,
    account: call.account,
    inputs: call.inputs ?? null,
    label: call.label ?? null,
    confirmedAt: call.confirmedAt ?? null,
    status: call.status,
    problem: call.problem ?? null,
  };
}

async function openView(ctx: QueryCtx, viewer: Doc<'people'>, viewId: string) {
  const id = ctx.db.normalizeId('recordViews', viewId);
  const view = id && (await ctx.db.get('recordViews', id));
  return view?.viewerId === viewer._id && view.open ? view : null;
}

export const mine = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const person = await requirePerson(ctx);
    const calls = await ctx.db
      .query('calls')
      .withIndex('by_person', (q) => q.eq('personId', person._id))
      .order('desc')
      .paginate(paginationOpts);
    return { ...calls, page: calls.page.map(callCard) };
  },
});

export const opened = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const answered = async (status: 'approved' | 'declined') =>
      await ctx.db
        .query('requests')
        .withIndex('by_decision', (q) => q.eq('personId', person._id).eq('status', status))
        .order('desc')
        .take(MAX_OPENED);
    const requests = [...(await answered('approved')), ...(await answered('declined'))];
    const rows = await Promise.all(
      requests.map(async (request) => {
        const tool = await ctx.db.get('tools', request.toolId);
        return {
          id: request._id,
          at: request.decidedAt ?? request._creationTime,
          by: await nameOf(ctx, request.decidedBy),
          tool: tool?.name ?? '',
          slug: tool?.slug ?? '',
          level: request.openedLevel ?? request.level,
          note: request.note ?? null,
          once: request.openedOnce === true,
          kind: request.status === 'approved' ? ('opened' as const) : ('declined' as const),
        };
      }),
    );
    return rows.sort((a, b) => b.at - a.at).slice(0, MAX_OPENED);
  },
});

export const viewsOfMe = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const views = await ctx.db
      .query('recordViews')
      .withIndex('by_person', (q) => q.eq('personId', person._id))
      .order('desc')
      .take(20);
    return await Promise.all(
      views.map(async (view) => ({
        id: view._id,
        at: view._creationTime,
        viewer: await nameOf(ctx, view.viewerId),
        reason: view.reason,
      })),
    );
  },
});

export const openRecord = mutation({
  args: { personId: v.id('people'), reason: v.string() },
  handler: async (ctx, { personId, reason }) => {
    const admin = await requireAdmin(ctx);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const why = reason.trim().slice(0, MAX_REASON);
    if (!why) refuse('Say why you need to see this record.');
    const viewId = await ctx.db.insert('recordViews', { viewerId: admin._id, personId, reason: why, open: true });
    await log(ctx, {
      kind: 'record.opened',
      actorId: admin._id,
      personId,
      detail: `Opened the record of ${person.name}: ${why}`,
    });
    await ctx.scheduler.runAfter(VIEW_MS, internal.activity.closeView, { viewId });
    return viewId;
  },
});

export const closeView = internalMutation({
  args: { viewId: v.id('recordViews') },
  handler: async (ctx, { viewId }) => {
    if (await ctx.db.get('recordViews', viewId)) await ctx.db.patch('recordViews', viewId, { open: false });
  },
});

export const view = query({
  args: { viewId: v.string() },
  handler: async (ctx, { viewId }) => {
    const found = await openView(ctx, await requireAdmin(ctx), viewId);
    const person = found && (await ctx.db.get('people', found.personId));
    return person ? { person: personCard(person), reason: found.reason } : null;
  },
});

export const record = query({
  args: { viewId: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { viewId, paginationOpts }) => {
    const found =
      (await openView(ctx, await requireAdmin(ctx), viewId)) ?? refuse('This view is closed. Open the record again.');
    const calls = await ctx.db
      .query('calls')
      .withIndex('by_person', (q) => q.eq('personId', found.personId))
      .order('desc')
      .paginate(paginationOpts);
    return { ...calls, page: calls.page.map(callCard) };
  },
});
