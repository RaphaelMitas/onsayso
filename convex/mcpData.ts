import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalMutation, internalQuery } from './_generated/server';
import { levelWords } from './lib/describe';
import { appLink } from './lib/links';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { loadSettings } from './lib/settings';
import { inputProblem } from './lib/input';
import { askedWords, requestNews } from './lib/requestNews';
import { findAction, toolsForAgent, usableActions } from './lib/toolNames';
import { askFor } from './requests';
import { level } from './schema';
import { toolCalled, visibleTools } from './tools';

const MAX_FOUND = 25;

export const caller = internalQuery({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') return null;
    return { name: person.name, company: (await loadSettings(ctx)).companyName };
  },
});

export const actions = internalQuery({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const person = await ctx.db.get('people', personId);
    if (!person) return [];
    return (await usableActions(ctx, person)).map(({ tool, action, name }) => ({
      name,
      title: `${tool.name}: ${action.title}`,
      description: action.description,
      inputSchema: action.inputSchema,
      isLook: action.level === 'look',
    }));
  },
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
    const rows = (await toolsForAgent(ctx, person, await visibleTools(ctx))).map(({ tool, held, actions }) => {
      const own = actions.filter(({ action }) => action.enabled);
      const score = scoreOf(
        wanted,
        tool,
        own.map(({ action }) => action),
      );
      return { tool, held, own, score };
    });
    const matching = rows.filter(({ score }) => score > 0);
    const found = (matching.length > 0 ? matching : rows).sort((a, b) => b.score - a.score).slice(0, MAX_FOUND);
    return await Promise.all(
      found.map(async ({ tool, held, own }) => ({
        tool: tool.slug,
        name: tool.name,
        description: tool.description,
        access: held ? `open: ${levelWords[held]}` : 'locked',
        decides: await nameOf(ctx, tool.ownerId),
        actions: own.map(({ action, name, usable }) => ({
          action: name,
          title: action.title,
          level: action.level,
          usable,
          ...(usable ? { input: action.inputSchema } : {}),
        })),
      })),
    );
  },
});

export const ask = internalMutation({
  args: {
    personId: v.id('people'),
    agent: v.string(),
    slug: v.string(),
    level,
    reason: v.string(),
    attempt: v.optional(v.object({ name: v.string(), input: v.string() })),
  },
  handler: async (ctx, { personId, agent, slug, level: wanted, reason, attempt }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') refuse('Your access is paused. Ask an admin.');
    const tool = await toolCalled(ctx, slug);
    if (!tool || tool.status === 'draft') refuse(`There is no tool called "${slug}". Use find_tools to see all tools.`);
    const found = attempt && (await findAction(ctx, person, attempt.name));
    if (attempt && found?.tool._id !== tool._id) refuse(`There is no action called "${attempt.name}" in ${tool.name}.`);
    const problem = found && attempt && inputProblem(found.action.inputSchema, attempt.input);
    if (problem) refuse(`${problem} Expected: ${found.action.inputSchema}`);
    const { requestId, outcome } = await askFor(ctx, {
      person,
      tool,
      level: wanted,
      reason,
      agent,
      attempt: found && attempt && { action: found.action, input: attempt.input },
    });
    const request = (await ctx.db.get('requests', requestId)) ?? refuse('This request no longer exists.');
    return {
      requestId,
      link: appLink(`/requests/${requestId}`),
      said: await askedWords(ctx, { request, tool, person }, outcome),
    };
  },
});

export type Progress =
  { type: 'missing' } | { type: 'waiting'; text: string } | { type: 'decided'; ok: boolean; text: string };

export async function requestProgress(ctx: QueryCtx, request: Doc<'requests'>): Promise<Progress> {
  const news = await requestNews(ctx, request);
  if (news) return news;
  const tool = await ctx.db.get('tools', request.toolId);
  const by = await nameOf(ctx, request.decidedBy);
  const name = tool?.name ?? 'the tool';
  const opened = levelWords[request.openedLevel ?? request.level];
  return {
    type: 'decided',
    ok: true,
    text: `${by} opened ${name}: ${opened}.${request.note ? ` ${by} wrote: "${request.note}"` : ''} If its actions are not in your list yet, get them with find_tools and use run_action.`,
  };
}

async function checkProgress(ctx: QueryCtx, check: Doc<'checks'>): Promise<Progress> {
  const call = await ctx.db.get('calls', check.callId);
  const person = await nameOf(ctx, check.personId);
  if (check.status === 'waiting') return { type: 'waiting', text: `${person} has not decided yet.` };
  if (check.status === 'running') return { type: 'waiting', text: `${person} said yes. It is running.` };
  const answer = (ok: boolean, text: string) => ({
    type: 'decided' as const,
    ok,
    text: [text, check.result].filter(Boolean).join('\n'),
  });
  if (check.status === 'done') {
    const forgotten = check.result === undefined ? ' The result is no longer kept.' : '';
    return answer(true, `${person} said yes and it is done.${forgotten}`);
  }
  if (check.status === 'stopped') return answer(false, `${person} said no. Do not try it again.`);
  return answer(false, call?.problem ?? 'It did not work.');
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
