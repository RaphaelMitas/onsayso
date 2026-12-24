import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalMutation, internalQuery } from './_generated/server';
import { accessOf, levelIn } from './lib/access';
import { levelWords } from './lib/describe';
import { appLink } from './lib/links';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { loadSettings } from './lib/settings';
import { namedActions } from './lib/toolNames';
import { openRequest } from './requests';
import { level } from './schema';
import { visibleTools } from './tools';

const MAX_FOUND = 25;

export const caller = internalQuery({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') return null;
    return { name: person.name, company: (await loadSettings(ctx)).companyName };
  },
});

async function turnedOff(ctx: QueryCtx, personId: Id<'people'>) {
  const settings = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(1000);
  return new Set(settings.filter(({ choice }) => choice === 'never').map(({ toolId, key }) => `${toolId} ${key}`));
}

async function openActions(ctx: QueryCtx, personId: Id<'people'>) {
  const off = await turnedOff(ctx, personId);
  const seen = new Set<string>();
  return (await namedActions(ctx, personId, await visibleTools(ctx))).filter(({ tool, action, name, open }) => {
    if (!open || off.has(`${tool._id} ${action.name}`) || seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

export const actions = internalQuery({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) =>
    (await openActions(ctx, personId)).map(({ tool, action, name }) => ({
      name,
      title: `${tool.name}: ${action.title}`,
      description: action.description,
      inputSchema: action.inputSchema,
      isLook: action.level === 'look',
    })),
});

function scoreOf(words: string[], tool: Doc<'tools'>, actions: Doc<'actions'>[]) {
  const text = [
    tool.slug,
    tool.name,
    tool.description,
    ...actions.flatMap((action) => [action.title, action.description]),
  ]
    .join(' ')
    .toLowerCase();
  return words.filter((word) => text.includes(word)).length;
}

export const find = internalQuery({
  args: { personId: v.id('people'), words: v.string() },
  handler: async (ctx, { personId, words }) => {
    const person = await ctx.db.get('people', personId);
    if (!person) return [];
    const wanted = words
      .toLowerCase()
      .split(/\s+/)
      .map((word) => word.replace(/s$/, ''))
      .filter((word) => word.length > 1);
    const tools = await visibleTools(ctx);
    const access = await accessOf(ctx, person);
    const usable = new Set((await openActions(ctx, personId)).map(({ action }) => action._id));
    const named = await namedActions(ctx, personId, tools);
    const rows = tools.map((tool) => {
      const own = named.filter(({ tool: { _id }, action }) => _id === tool._id && action.enabled);
      const score = scoreOf(
        wanted,
        tool,
        own.map(({ action }) => action),
      );
      return { tool, own, score };
    });
    const matching = rows.filter(({ score }) => score > 0);
    const found = (matching.length > 0 ? matching : rows).sort((a, b) => b.score - a.score).slice(0, MAX_FOUND);
    return await Promise.all(
      found.map(async ({ tool, own }) => {
        const held = levelIn(access.get(tool._id));
        return {
          tool: tool.slug,
          name: tool.name,
          description: tool.description,
          access: held ? `open: ${levelWords[held]}` : 'locked',
          decides: await nameOf(ctx, tool.ownerId),
          actions: own.map(({ action, name }) => ({
            action: name,
            title: action.title,
            level: action.level,
            usable: usable.has(action._id),
            ...(usable.has(action._id) ? { input: action.inputSchema } : {}),
          })),
        };
      }),
    );
  },
});

export const ask = internalMutation({
  args: { personId: v.id('people'), agent: v.string(), slug: v.string(), level, reason: v.string() },
  handler: async (ctx, { personId, agent, slug, level: wanted, reason }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') refuse('Your access is paused. Ask an admin.');
    const tool = await ctx.db
      .query('tools')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!tool || tool.status === 'draft') refuse(`There is no tool called "${slug}". Use find_tools to see all tools.`);
    const requestId = await openRequest(ctx, { person, tool, level: wanted, reason, agent });
    return {
      requestId,
      link: appLink(`/requests/${requestId}`),
      tool: tool.name,
      owner: await nameOf(ctx, tool.ownerId),
    };
  },
});

type Progress =
  | { type: 'missing' }
  | { type: 'waiting'; text: string }
  | { type: 'decided'; ok: boolean; text: string }
  | { type: 'finished'; checkId: Id<'checks'>; ok: boolean; text: string };

async function requestProgress(ctx: QueryCtx, request: Doc<'requests'>): Promise<Progress> {
  const tool = await ctx.db.get('tools', request.toolId);
  const by = await nameOf(ctx, request.decidedBy);
  const name = tool?.name ?? 'the tool';
  if (request.status === 'waiting') {
    return { type: 'waiting', text: `${await nameOf(ctx, tool?.ownerId)} has not decided about ${name} yet.` };
  }
  if (request.status === 'withdrawn') return { type: 'decided', ok: false, text: 'The request was withdrawn.' };
  if (request.status === 'declined') {
    return { type: 'decided', ok: false, text: `${by} declined the request for ${name}: ${request.note ?? ''}` };
  }
  const opened = levelWords[request.openedLevel ?? request.level];
  return {
    type: 'decided',
    ok: true,
    text: `${by} opened ${name}: ${opened}. If its actions are not in your list yet, get them with find_tools and use run_action.`,
  };
}

async function checkProgress(ctx: QueryCtx, check: Doc<'checks'>): Promise<Progress> {
  const call = await ctx.db.get('calls', check.callId);
  const person = await nameOf(ctx, check.personId);
  if (check.status === 'waiting') return { type: 'waiting', text: `${person} has not decided yet.` };
  if (check.status === 'running') return { type: 'waiting', text: `${person} said yes. It is running.` };
  const finished = { type: 'finished' as const, checkId: check._id };
  if (check.status === 'done') return { ...finished, ok: true, text: `${person} said yes and it is done.` };
  if (check.status === 'stopped') return { ...finished, ok: false, text: `${person} said no. Do not try it again.` };
  return { ...finished, ok: false, text: call?.problem ?? 'It did not work.' };
}

export const progress = internalQuery({
  args: { personId: v.id('people'), id: v.string() },
  handler: async (ctx, { personId, id }): Promise<Progress> => {
    const requestId = ctx.db.normalizeId('requests', id);
    const request = requestId && (await ctx.db.get('requests', requestId));
    if (request?.personId === personId) return await requestProgress(ctx, request);
    const checkId = ctx.db.normalizeId('checks', id);
    const check = checkId && (await ctx.db.get('checks', checkId));
    if (check?.personId === personId) return await checkProgress(ctx, check);
    return { type: 'missing' };
  },
});
