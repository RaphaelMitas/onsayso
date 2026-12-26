import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalMutation, internalQuery } from './_generated/server';
import { covers } from './lib/access';
import { agoWords, levelWords } from './lib/describe';
import { appLink } from './lib/links';
import { pausedProblem } from './lib/pause';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { loadSettings } from './lib/settings';
import { inputProblem } from './lib/input';
import { askedWords, requestNews } from './lib/requestNews';
import type { AgentAction } from './lib/toolNames';
import { findAction, toolsForAgent, usableActions } from './lib/toolNames';
import { schemaWithWhy, splitWhy } from './lib/why';
import { pauseOf, pauseWords } from './loops';
import { askFor } from './requests';
import { labelOf, messageFor } from './checks';
import { agent, level } from './schema';
import { toolCalled, visibleTools } from './tools';

const MAX_FOUND = 25;
const MAX_NEWS = 5;
const NEWS_KEPT_MS = 3 * 24 * 60 * 60_000;

export type News = { requestId: Id<'requests'>; text: string };

async function newsFor(ctx: QueryCtx, personId: Id<'people'>, agentName: string): Promise<News[]> {
  const since = Date.now() - NEWS_KEPT_MS;
  const decided = async (status: 'approved' | 'declined') =>
    await ctx.db
      .query('requests')
      .withIndex('by_decision', (q) => q.eq('personId', personId).eq('status', status).gt('decidedAt', since))
      .order('desc')
      .take(MAX_NEWS);
  const untold = [...(await decided('approved')), ...(await decided('declined'))].filter(
    (request) => request.agent === agentName && request.agentToldAt === undefined,
  );
  return await Promise.all(
    untold.map(async (request) => {
      const tool = await ctx.db.get('tools', request.toolId);
      const did = request.status === 'approved' ? 'opened' : 'declined';
      const when = agoWords(request.decidedAt ?? since);
      const progress = await requestProgress(ctx, request);
      const text = 'text' in progress ? progress.text : '';
      return {
        requestId: request._id,
        text: `News since your last call: ${tool?.name ?? 'A tool'} was ${did} ${when}. You wanted it for: "${request.reason}"\n${text}`,
      };
    }),
  );
}

export const caller = internalQuery({
  args: { personId: v.id('people'), agent },
  handler: async (ctx, { personId, agent: calling }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') return null;
    const pause = await pauseOf(ctx, { personId, agent: calling });
    return {
      name: person.name,
      company: (await loadSettings(ctx)).companyName,
      paused: (await pausedProblem(ctx)) ?? (pause && pauseWords(pause, person.name)),
      news: await newsFor(ctx, personId, calling.name),
    };
  },
});

export const told = internalMutation({
  args: { requestIds: v.array(v.id('requests')) },
  handler: async (ctx, { requestIds }) => {
    for (const requestId of requestIds) await ctx.db.patch('requests', requestId, { agentToldAt: Date.now() });
  },
});

export const actions = internalQuery({
  args: { personId: v.id('people'), agent },
  handler: async (ctx, { personId, agent: calling }) => {
    const person = await ctx.db.get('people', personId);
    if (!person) return [];
    return (await usableActions(ctx, person, calling)).map(({ tool, action, name }) => ({
      name,
      title: `${tool.name}: ${action.title}`,
      description: action.description,
      inputSchema: JSON.stringify(schemaWithWhy(action)),
      isLook: action.level === 'look',
    }));
  },
});

function scoreOf(words: string[], tool: Doc<'tools'>, actions: Doc<'actions'>[]) {
  const text = [
    tool.slug,
    tool.name,
    tool.description,
    tool.words ?? '',
    ...(tool.examples ?? []),
    ...actions.flatMap((action) => [action.title, action.description]),
  ]
    .join(' ')
    .toLowerCase();
  return words.filter((word) => text.includes(word)).length;
}

function ruleWords({ tool, action, rule }: AgentAction, person: string, owner: string) {
  if (action.check === 'people' && rule === 'never') {
    return `for people only. ${person} can do it in the browser, AI apps can't`;
  }
  const words = {
    run: 'runs directly',
    ask: `runs after an OK from ${person}`,
    never: `turned off for AI apps by ${person}, not by the owner. Only ${person} can turn it on again: ${appLink(`/tools/${tool.slug}`)}`,
    locked: `locked. ${owner} decides, request_access asks for it with level "${action.level}"`,
    disabled: `turned off for everyone. ${owner}, who runs ${tool.name}, can turn it on`,
    unavailable: 'not available right now',
  } satisfies Record<AgentAction['rule'], string>;
  return words[rule];
}

function actionCard(each: AgentAction, person: string, owner: string) {
  const { action, name, usable } = each;
  return {
    action: name,
    title: action.title,
    level: action.level,
    usable,
    now: ruleWords(each, person, owner),
    ...(usable ? { input: schemaWithWhy(action) } : {}),
  };
}

export const find = internalQuery({
  args: { personId: v.id('people'), agent, words: v.string() },
  handler: async (ctx, { personId, agent: calling, words }) => {
    const person = await ctx.db.get('people', personId);
    if (!person) return [];
    const wanted = words
      .toLowerCase()
      .split(/\s+/)
      .map((word) => word.replace(/s$/, ''))
      .filter((word) => word.length > 1);
    const tools = await toolsForAgent(ctx, { person, agent: calling, tools: await visibleTools(ctx) });
    const rows = tools.map(({ tool, held, actions }) => {
      const enabled = actions.filter(({ action }) => action.enabled).map(({ action }) => action);
      return { tool, held, actions, score: scoreOf(wanted, tool, enabled) };
    });
    const matching = rows.filter(({ score }) => score > 0);
    const found = (matching.length > 0 ? matching : rows).sort((a, b) => b.score - a.score).slice(0, MAX_FOUND);
    return await Promise.all(
      found.map(async ({ tool, held, actions }) => {
        const owner = (await nameOf(ctx, tool.ownerId)) ?? 'The owner';
        return {
          tool: tool.slug,
          name: tool.name,
          description: tool.description,
          access: held ? `open: ${levelWords[held]}` : 'locked',
          decides: owner,
          actions: actions.map((each) => actionCard(each, person.name, owner)),
        };
      }),
    );
  },
});

export const ask = internalMutation({
  args: {
    personId: v.id('people'),
    agent,
    slug: v.string(),
    level,
    reason: v.string(),
    attempt: v.optional(v.object({ name: v.string(), input: v.string() })),
  },
  handler: async (ctx, { personId, agent: calling, slug, level: wanted, reason, attempt }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') refuse('Your access is paused. Ask an admin.');
    const tool = await toolCalled(ctx, slug);
    if (!tool || tool.status === 'draft') refuse(`There is no tool called "${slug}". Use find_tools to see all tools.`);
    const found = attempt && (await findAction(ctx, { person, agent: calling }, attempt.name));
    if (attempt && found?.tool._id !== tool._id) refuse(`There is no action called "${attempt.name}" in ${tool.name}.`);
    const input = found && attempt && splitWhy(found.action, attempt.input).input;
    const problem = found && input && inputProblem(found.action.inputSchema, input);
    if (problem) refuse(`${problem} Expected: ${found.action.inputSchema}`);
    const { requestId, outcome } = await askFor(ctx, {
      person,
      tool,
      level: wanted,
      reason,
      agent: calling.name,
      attempt: found && input ? { action: found.action, input } : undefined,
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
  | { type: 'missing' }
  | { type: 'waiting'; text: string; label?: string; message?: string; isNew?: boolean }
  | { type: 'decided'; ok: boolean; text: string; requestId?: Id<'requests'> };

async function nowOpen(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  const [{ actions }] = await toolsForAgent(ctx, { person, tools: [tool] });
  return actions.filter(({ usable }) => usable).map((each) => actionCard(each, person.name, ''));
}

async function openedText(ctx: QueryCtx, request: Doc<'requests'>, tool: Doc<'tools'>) {
  const person = await ctx.db.get('people', request.personId);
  const by = (await nameOf(ctx, request.decidedBy)) ?? 'The owner';
  const opened = request.openedLevel ?? request.level;
  const note = request.note ? `${by} wrote: "${request.note}"` : '';
  const isLess = !covers(opened, request.level);
  const actions = person ? await nowOpen(ctx, person, tool) : [];
  return [
    `${by} opened ${tool.name}: ${levelWords[opened]}. This stays open.`,
    isLess
      ? `This is less than you asked for, which was to ${levelWords[request.level]}. Tell ${person?.name ?? 'the person'}. Do not ask again unless they want you to.`
      : '',
    note,
    actions.length > 0
      ? `Go on with run_action, no search needed. What you can use there now:\n${JSON.stringify(actions, null, 2)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function requestProgress(ctx: QueryCtx, request: Doc<'requests'>): Promise<Progress> {
  const news = await requestNews(ctx, request);
  if (news) return news;
  const tool = await ctx.db.get('tools', request.toolId);
  const by = await nameOf(ctx, request.decidedBy);
  const name = tool?.name ?? 'the tool';
  if (!tool) return { type: 'decided', ok: false, text: 'This tool no longer exists.' };
  return { type: 'decided', ok: true, text: await openedText(ctx, request, tool) };
}

const NEW_MS = 15_000;
const isNew = ({ _creationTime }: { _creationTime: number }) => Date.now() - _creationTime < NEW_MS;

async function checkProgress(ctx: QueryCtx, check: Doc<'checks'>): Promise<Progress> {
  const call = await ctx.db.get('calls', check.callId);
  const person = await nameOf(ctx, check.personId);
  if (check.status === 'waiting') {
    const action = await ctx.db.get('actions', check.actionId);
    const label = action && check.input !== undefined ? labelOf(action, check.input) : 'A change';
    const message = await messageFor(ctx, check, label);
    return { type: 'waiting', text: `${person} has not decided yet.`, label, message, isNew: isNew(check) };
  }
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
    if (request?.personId === personId) {
      const progress = await requestProgress(ctx, request);
      if (progress.type === 'waiting') {
        const message = `${progress.text} The request is here: ${appLink(`/requests/${request._id}`)}`;
        return { ...progress, message, isNew: isNew(request) };
      }
      return progress.type === 'decided' && request.status !== 'waiting'
        ? { ...progress, requestId: request._id }
        : progress;
    }
    const checkId = ctx.db.normalizeId('checks', id);
    const check = checkId && (await ctx.db.get('checks', checkId));
    if (check?.personId === personId) return await checkProgress(ctx, check);
    return { type: 'missing' };
  },
});
