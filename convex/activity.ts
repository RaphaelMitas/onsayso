import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { askGuardian, askState, guardianFor, reasonFrom, VIEW_MS } from './lib/guardian';
import { nameOf, personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { log, requireAdmin, requirePerson } from './lib/viewer';

const MAX_OPENED = 50;

export function callCard(call: Doc<'calls'>) {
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

async function viewOf(ctx: QueryCtx, viewer: Doc<'people'>, viewId: string) {
  const id = ctx.db.normalizeId('recordViews', viewId);
  const view = id && (await ctx.db.get('recordViews', id));
  return view?.viewerId === viewer._id && !view.searchId && (view.open || view.status) ? view : null;
}

function toThemselves({ status, problem }: Doc<'calls'>, name: string) {
  if (!problem || status !== 'refused') return problem ?? null;
  return problem
    .replace(/"([^"]*)"/g, '“$1”')
    .replaceAll(name, 'you')
    .replace(/(^|[.:] )you\b/g, '$1You');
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
    const page = calls.page.map((call) => ({ ...callCard(call), problem: toThemselves(call, person.name) }));
    return { ...calls, page };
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
      .take(MAX_OPENED);
    const opened = views.filter((view) => view.status === undefined);
    return await Promise.all(
      opened.map(async (view) => {
        const search = view.searchId && (await ctx.db.get('toolSearches', view.searchId));
        const tool = search && (await ctx.db.get('tools', search.toolId));
        return {
          id: view._id,
          at: view.openedAt ?? view._creationTime,
          viewer: await nameOf(ctx, view.viewerId),
          reason: view.reason,
          agreedBy: await nameOf(ctx, view.agreedBy),
          search: search ? { tool: tool?.name ?? '', from: search.from, to: search.to } : null,
        };
      }),
    );
  },
});

async function startView(ctx: MutationCtx, admin: Doc<'people'>, view: Doc<'recordViews'>) {
  const { _id: viewId, personId, reason } = view;
  await ctx.db.patch('recordViews', viewId, { open: true, status: undefined, openedAt: Date.now() });
  await log(ctx, {
    kind: 'record.opened',
    actorId: admin._id,
    personId,
    detail: `Opened the record of ${await nameOf(ctx, personId)}: ${reason}`,
  });
  await ctx.scheduler.runAfter(VIEW_MS, internal.activity.closeView, { viewId });
}

export const openRecord = mutation({
  args: { personId: v.id('people'), reason: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const person = (await ctx.db.get('people', args.personId)) ?? refuse('This person no longer exists.');
    const reason = reasonFrom(args.reason, 'Say why you need to see this record.');
    const guardian = await guardianFor(ctx, admin);
    const viewId = await ctx.db.insert('recordViews', {
      viewerId: admin._id,
      personId: person._id,
      reason,
      open: false,
      status: 'waiting',
    });
    const view = await ctx.db.get('recordViews', viewId);
    if (!guardian && view) await startView(ctx, admin, view);
    if (guardian) {
      const detail = `Asked ${guardian.name} to agree to opening the record of ${person.name}: ${reason}`;
      await log(ctx, { kind: 'record.asked', actorId: admin._id, personId: person._id, detail });
      await askGuardian(ctx, guardian, admin, `open the record of ${person.name}`);
    }
    return viewId;
  },
});

export const openAgreed = mutation({
  args: { viewId: v.id('recordViews') },
  handler: async (ctx, { viewId }) => {
    const admin = await requireAdmin(ctx);
    const view = await viewOf(ctx, admin, viewId);
    if (view?.status !== 'waiting' || !view.agreedBy) refuse('Nobody agreed to this yet.');
    await startView(ctx, admin, view);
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
    const found = await viewOf(ctx, await requireAdmin(ctx), viewId);
    const person = found && (await ctx.db.get('people', found.personId));
    if (!person) return null;
    return { id: found._id, person: personCard(person), reason: found.reason, state: await askState(ctx, found) };
  },
});

export const record = query({
  args: { viewId: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { viewId, paginationOpts }) => {
    const found = await viewOf(ctx, await requireAdmin(ctx), viewId);
    if (!found?.open) refuse('This view is closed. Open the record again.');
    const calls = await ctx.db
      .query('calls')
      .withIndex('by_person', (q) => q.eq('personId', found.personId))
      .order('desc')
      .paginate(paginationOpts);
    return { ...calls, page: calls.page.map(callCard) };
  },
});
