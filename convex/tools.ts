import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { accessOf, grantsOn, levelIn, levelsWith, newRoster } from './lib/access';
import { actionChanges, isStricter, toolChanges } from './lib/changeWords';
import {
  amountOf,
  amountWords,
  hasCurrency,
  limitFieldsOf,
  perDayChoices,
  unitOf,
  wordsOfLimit,
} from './lib/limitRule';
import { cloudAccountOf } from './lib/cloudAccount';
import { closeAnswered, passSelfGain, setGrant, waitingOn } from './lib/openAccess';
import { endPass, onceOn, unusedPasses } from './lib/passes';
import { nameOf, reason, subjectCard } from './lib/present';
import { askAgainAsChange, forgetGoAheads } from './lib/becomeChange';
import { fieldsOf } from './lib/input';
import { newComputerCard, requireMayTurnOn } from './lib/newComputer';
import { refuse } from './lib/refuse';
import { awaitsAnswer } from './lib/requestFacts';
import { handOver } from './lib/successors';
import { isOthersTable, requireTableWords } from './lib/tableWords';
import { otherAdmins, tell } from './lib/tell';
import {
  activeAdmins,
  decidersOf,
  log,
  needsAdmin,
  requireAdmin,
  requirePerson,
  requireToolRunner,
  runsTool,
} from './lib/viewer';
import { requestDecided } from './notify';
import { actionCheck, actionLimit, level } from './schema';
import { deleteTable } from './tables';

export const MAX_TOOLS = 1000;
const MAX_ASKED = 200;
const statusWords = { paused: 'Paused', active: 'Turned on' };
export const MAX_ACTIONS = 200;

async function toolsThatAre(ctx: QueryCtx, status: Doc<'tools'>['status']) {
  return await ctx.db
    .query('tools')
    .withIndex('by_status', (q) => q.eq('status', status))
    .take(MAX_TOOLS);
}

export const visibleTools = (ctx: QueryCtx) => toolsThatAre(ctx, 'active');

export async function actionsOf(ctx: QueryCtx, toolId: Id<'tools'>) {
  return await ctx.db
    .query('actions')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId))
    .take(MAX_ACTIONS);
}

export async function toolCalled(ctx: QueryCtx, slug: string) {
  return await ctx.db
    .query('tools')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .unique();
}

export async function latestRequest(ctx: QueryCtx, personId: Id<'people'>, toolId: Id<'tools'>, isAnyKind = false) {
  const requests = ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('toolId', toolId))
    .order('desc');
  for await (const request of requests) if (isAnyKind || !request.beyondLimit) return request;
  return null;
}

async function requestCard(ctx: QueryCtx, tool: Doc<'tools'>, personId: Id<'people'>) {
  const request = await latestRequest(ctx, personId, tool._id);
  if (request?.status !== 'waiting' && request?.status !== 'declined') return null;
  return {
    id: request._id,
    status: request.status,
    level: request.level,
    agent: request.agent ?? null,
    note: request.note ?? null,
    hasQuestion: awaitsAnswer(request),
    escalated: await needsAdmin(ctx, request, tool),
    decidedBy: await nameOf(ctx, request.decidedBy),
    askedAt: request._creationTime,
  };
}

async function toolsAskedFor(ctx: QueryCtx, person: Doc<'people'>) {
  const requests = await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id))
    .order('desc')
    .take(MAX_ASKED);
  return new Set(requests.map(({ toolId }) => toolId));
}

function toolCard(tool: Doc<'tools'>) {
  return {
    id: tool._id,
    slug: tool.slug,
    name: tool.name,
    description: tool.description,
    kind: tool.kind,
    status: tool.status,
    pausedByAdmin: tool.pausedByAdmin === true,
    browser: tool.browser,
    isOffline: tool.isOffline === true,
  };
}

export async function homeCards(ctx: QueryCtx, person: Doc<'people'>, tools: Doc<'tools'>[]) {
  const access = await accessOf(ctx, person);
  const admins = await activeAdmins(ctx);
  const cards = tools.map(async (tool) => {
    const paths = access.get(tool._id) ?? [];
    const held = tool.status === 'active' ? levelIn(paths) : null;
    return {
      ...toolCard(tool),
      level: held,
      newComputer: await newComputerCard(ctx, person, tool),
      reasons: held ? await Promise.all(paths.map((path) => reason(ctx, path))) : [],
      owner: await nameOf(ctx, tool.ownerId),
      isOwner: tool.ownerId === person._id,
      deciders: await decidersOf(ctx, { request: { personId: person._id }, tool }, admins),
      request: held === 'change' ? null : await requestCard(ctx, tool, person._id),
    };
  });
  return await Promise.all(cards);
}

export const home = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const access = await accessOf(ctx, person);
    const asked = await toolsAskedFor(ctx, person);
    const sleeping = [...(await toolsThatAre(ctx, 'draft')), ...(await toolsThatAre(ctx, 'paused'))];
    const tools = [...(await visibleTools(ctx)), ...sleeping.filter((tool) => runsTool(person, tool))].filter(
      (tool) => !isOthersTable(tool, person) || access.has(tool._id) || asked.has(tool._id),
    );
    return (await homeCards(ctx, person, tools)).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const get = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const person = await requirePerson(ctx);
    const tool = await toolCalled(ctx, slug);
    if (!tool || tool.status === 'removed' || (tool.status !== 'active' && !runsTool(person, tool))) return null;
    const paths = (await accessOf(ctx, person)).get(tool._id) ?? [];
    const held = tool.status === 'active' ? levelIn(paths) : null;
    const choices = await ctx.db
      .query('agentSettings')
      .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id))
      .take(MAX_ACTIONS);
    const account = tool.account && (await cloudAccountOf(ctx, tool, person._id)).account;
    const actions = await actionsOf(ctx, tool._id);
    const isHidden = tool.kind === 'table' && !held && !runsTool(person, tool);
    return {
      ...toolCard(tool),
      level: held,
      newComputer: await newComputerCard(ctx, person, tool),
      reasons: held ? await Promise.all(paths.map((path) => reason(ctx, path))) : [],
      owner: { id: tool.ownerId, name: await nameOf(ctx, tool.ownerId) },
      canManage: runsTool(person, tool),
      deciders: await decidersOf(ctx, { request: { personId: person._id }, tool }, await activeAdmins(ctx)),
      request: held === 'change' ? null : await requestCard(ctx, tool, person._id),
      allowGroups: tool.allowGroups,
      logInputs: tool.logInputs,
      hasKey: tool.keyHash !== undefined,
      webUrl: tool.webUrl ?? null,
      words: isHidden ? '' : (tool.words ?? ''),
      examples: isHidden ? [] : (tool.examples ?? []),
      account: tool.account ? { type: tool.account, connected: account?.status === 'active' } : null,
      choices: Object.fromEntries(
        choices.filter(({ agent }) => agent === undefined).map((choice) => [choice.key, choice.choice]),
      ),
      actions: actions
        .filter((action) => action.enabled || runsTool(person, tool))
        .map((action) => ({
          id: action._id,
          name: action.name,
          title: action.title,
          description: action.description,
          level: action.level,
          check: action.check,
          limit: action.limit ?? null,
          limitWords: wordsOfLimit(action),
          limitUpTo: action.limit ? amountWords(action.limit.amount, unitOf(action.inputSchema, action.limit)) : null,
          limitFields: tool.logInputs && action.level === 'change' ? limitFieldsOf(action.inputSchema) : [],
          hasCurrency: action.level === 'change' && hasCurrency(action.inputSchema),
          enabled: action.enabled,
          fields: fieldsOf(action.inputSchema),
        })),
    };
  },
});

async function askedBefore(ctx: QueryCtx, { requestId }: Doc<'grants'>) {
  const request = requestId && (await ctx.db.get('requests', requestId));
  return request ? { requestId, person: (await nameOf(ctx, request.personId)) ?? '', reason: request.reason } : null;
}

export const whoCanUse = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const { tool } = await requireToolRunner(ctx, toolId);
    const grants = await grantsOn(ctx, toolId);
    const roster = await newRoster(ctx);
    const rows = await Promise.all(
      grants.map(async (grant) => ({
        grantId: grant._id,
        level: grant.level,
        openedBy: await nameOf(ctx, grant.openedBy),
        openedAt: grant._creationTime,
        selfApproved: grant.selfApproved === true,
        asked: await askedBefore(ctx, grant),
        ...(await subjectCard(ctx, grant.subject, roster)),
      })),
    );
    const levels = tool.status === 'active' ? [...(await levelsWith(ctx, grants, roster)).values()] : [];
    const change = levels.filter((held) => held === 'change').length;
    return {
      total: levels.length,
      counts: { change, look: levels.length - change },
      rows,
      once: await onceOn(ctx, tool),
    };
  },
});

export const history = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    await requireToolRunner(ctx, toolId);
    const events = await ctx.db
      .query('events')
      .withIndex('by_tool', (q) => q.eq('toolId', toolId))
      .order('desc')
      .take(50);
    return await Promise.all(
      events.map(async (event) => ({
        id: event._id,
        at: event._creationTime,
        actor: await nameOf(ctx, event.actorId),
        detail: event.detail,
      })),
    );
  },
});

export const update = mutation({
  args: {
    toolId: v.id('tools'),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    allowGroups: v.optional(v.boolean()),
    logInputs: v.optional(v.boolean()),
    status: v.optional(v.union(v.literal('active'), v.literal('paused'))),
    ownerId: v.optional(v.id('people')),
  },
  handler: async (ctx, { toolId, ownerId, ...wanted }) => {
    const { person, tool } = await requireToolRunner(ctx, toolId);
    const change = tool.kind === 'table' ? { ...wanted, ...(await requireTableWords(ctx, wanted, tool)) } : wanted;
    if (tool.status === 'draft' && change.status) await requireAdmin(ctx);
    if (change.status === 'active' && tool.pausedByAdmin && !person.isAdmin) {
      refuse('An admin paused this tool. Only an admin can turn it on again.');
    }
    if (change.status === 'active') await requireMayTurnOn(ctx, person, tool);
    if (ownerId) await requireAdmin(ctx);
    if (change.allowGroups && tool.kind === 'table' && !person.isAdmin) {
      refuse('Ask an admin to allow groups and everyone for this table.');
    }
    if (change.name !== undefined && !change.name.trim()) refuse('Enter a name.');
    if (change.logInputs === false && (await actionsOf(ctx, toolId)).some(({ check }) => check === 'limit')) {
      refuse('An action here has a limit, and that needs the record. Take the limit away first.');
    }
    if (change.allowGroups === false) {
      const grants = await grantsOn(ctx, toolId);
      if (grants.some((grant) => grant.subject.type !== 'person')) {
        refuse('Close this tool for groups and everyone first.');
      }
    }
    const pausedByAdmin = change.status === 'paused' && (person.isAdmin || tool.pausedByAdmin === true);
    await ctx.db.patch('tools', toolId, {
      ...change,
      ...(change.status ? { pausedByAdmin } : {}),
      ...(change.status === 'active' ? { newComputer: undefined } : {}),
    });
    if (change.status === 'active') await closeAnswered(ctx, await waitingOn(ctx, toolId), person._id);
    const switched = change.status === undefined || change.status === tool.status ? [] : [statusWords[change.status]];
    for (const detail of [...toolChanges(tool, change), ...switched]) {
      await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail });
    }
    if (ownerId) await handOver(ctx, person, { tools: [{ id: toolId, next: ownerId }], groups: [] });
  },
});

export const remove = mutation({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<void> => {
    const { person, tool } = await requireToolRunner(ctx, toolId);
    const isTable = tool.kind === 'table';
    if (!isTable && tool.kind !== 'intranet') {
      refuse('Only office tools and tables can be removed. You can pause this one.');
    }
    for (const { subject: who } of await grantsOn(ctx, toolId)) {
      await setGrant(ctx, { actor: person, toolId, who, level: null });
    }
    const answer = { decidedBy: person._id, decidedAt: Date.now(), note: 'This tool was removed.' };
    for (const { _id } of await waitingOn(ctx, toolId)) {
      await ctx.db.patch('requests', _id, { status: 'declined', ...answer });
      await requestDecided(ctx, _id);
    }
    for (const pass of (await unusedPasses(ctx)).filter((each) => each.toolId === toolId)) {
      await endPass(ctx, pass, 'the tool was removed');
    }
    if (isTable) await deleteTable(ctx, toolId);
    await ctx.db.patch('tools', toolId, { status: 'removed', keyHash: undefined });
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: 'Removed, and closed for everyone' });
    const owner = await ctx.db.get('people', tool.ownerId);
    const others = isTable ? [] : await otherAdmins(ctx, [person._id]);
    await tell(ctx, owner?.status === 'active' && owner._id !== person._id ? [owner, ...others] : others, {
      subject: `${person.name} removed ${tool.name}`,
      lines: ['Nobody can use it any more. What was done with it stays in the record.'],
      button: { label: 'See your tools', path: '/' },
    });
  },
});

function limitFor(tool: Doc<'tools'>, { inputSchema }: Doc<'actions'>, { check, limit }: Partial<Doc<'actions'>>) {
  if (check !== 'limit') return undefined;
  const isWhole = limit && amountOf(limit.amount) && amountOf(limit.total) && perDayChoices.includes(limit.perDay);
  if (!isWhole || !limitFieldsOf(inputSchema).some(({ name }) => name === limit.field)) refuse('Choose a limit.');
  if (limit.total < limit.amount) refuse('Everyone together needs at least as much as one of these.');
  if (!tool.logInputs) refuse('A limit needs the record of what AI apps send. Turn that on in the settings first.');
  return limit;
}

export const updateAction = mutation({
  args: {
    actionId: v.id('actions'),
    enabled: v.optional(v.boolean()),
    check: v.optional(actionCheck),
    limit: v.optional(actionLimit),
    level: v.optional(level),
    title: v.optional(v.string()),
  },
  handler: async (ctx, { actionId, ...wanted }) => {
    const action = (await ctx.db.get('actions', actionId)) ?? refuse('This action no longer exists.');
    const { person, tool } = await requireToolRunner(ctx, action.toolId);
    if (action.ofTable && (wanted.title ?? wanted.level ?? wanted.check ?? wanted.limit)) {
      refuse('What the actions of a table do is fixed.');
    }
    const change = wanted.check ? { ...wanted, limit: limitFor(tool, action, wanted) } : wanted;
    if (wanted.limit && wanted.check !== 'limit') refuse('Choose the rule with a limit first.');
    if (change.title !== undefined && !change.title.trim()) refuse('Enter a name.');
    const { toolId } = action;
    await ctx.db.patch('actions', actionId, change);
    if (change.check && isStricter(change.check, action.check)) await forgetGoAheads(ctx, action);
    if (change.level === 'change' && action.level === 'look' && change.check === undefined) {
      await askAgainAsChange(ctx, action);
    }
    const details = actionChanges(action, (await ctx.db.get('actions', actionId)) ?? action);
    for (const detail of details) {
      await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail });
    }
    if (change.level === 'look' && action.level === 'change') {
      await passSelfGain(ctx, { actor: person, toolId, detail: `${person.name}: ${details.join('. ')}` });
    }
  },
});
