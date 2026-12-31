import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalMutation, internalQuery } from './_generated/server';
import type { Level } from './lib/access';
import { accessOf, covers } from './lib/access';
import { agoWords, levelWords } from './lib/describe';
import { wordsOfLimit } from './lib/limitRule';
import { appLink } from './lib/links';
import { pausedProblem } from './lib/pause';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { loadSettings } from './lib/settings';
import { isOthersTable, marked, saidBy, toolsThenTables } from './lib/tableWords';
import { gapWords, gapsIn, labelOf, readInput, readSchema, wrongIn } from './lib/input';
import { ruleOn } from './lib/gateway';
import { scoreOf, termsOf } from './lib/ownWords';
import { isPassOf, passFrom } from './lib/passes';
import { passOf } from './lib/requestFacts';
import { askedWords, requestNews } from './lib/requestNews';
import type { Agent } from './lib/gateway';
import type { AgentAction } from './lib/toolNames';
import { findAction, toolsForAgent, usableActions } from './lib/toolNames';
import { schemaWithWhy, splitWhy } from './lib/why';
import { pauseOf, pauseWords } from './loops';
import { askFor } from './requests';
import { messageFor } from './checks';
import { agent, level } from './schema';
import { actionsOf, toolCalled, visibleTools } from './tools';

const MOST_FOUND = { tools: 25, tables: 5 };
const MAX_NEWS = 5;
const NEWS_KEPT_MS = 3 * 24 * 60 * 60_000;

export type News = { requestId: Id<'requests'>; text: string };

async function newsWords(ctx: QueryCtx, request: Doc<'requests'>) {
  const tool = await ctx.db.get('tools', request.toolId);
  const name = tool ? marked(tool).name : 'a tool';
  const when = agoWords(request.decidedAt ?? request._creationTime);
  if (request.status === 'declined') return `${name} was declined ${when}`;
  const once = await passOf(ctx, request);
  if (once === 'gone') return `What was allowed once in ${name} was taken back`;
  return once ? `One action in ${name} was allowed once, ${when}` : `${name} was opened ${when}`;
}

async function isAbout(ctx: QueryCtx, request: Doc<'requests'>, agent: Agent) {
  if (request.agent !== agent.name || request.agentToldAt !== undefined) return false;
  const pass = request.openedOnce ? await passFrom(ctx, request._id) : null;
  return !pass || (await isPassOf(ctx, pass, agent));
}

async function newsFor(ctx: QueryCtx, personId: Id<'people'>, agent: Agent): Promise<News[]> {
  const since = Date.now() - NEWS_KEPT_MS;
  const decided = async (status: 'approved' | 'declined') =>
    await ctx.db
      .query('requests')
      .withIndex('by_decision', (q) => q.eq('personId', personId).eq('status', status).gt('decidedAt', since))
      .order('desc')
      .take(MAX_NEWS);
  const news: News[] = [];
  for (const request of [...(await decided('approved')), ...(await decided('declined'))]) {
    if (!(await isAbout(ctx, request, agent))) continue;
    const progress = await requestProgress(ctx, request, agent);
    const text = 'text' in progress ? progress.text : '';
    news.push({
      requestId: request._id,
      text: `News since your last call: ${await newsWords(ctx, request)}. You wanted it for: "${request.reason}"\n${text}`,
    });
  }
  return news;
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
      news: await newsFor(ctx, personId, calling),
    };
  },
});

export const told = internalMutation({
  args: { requestIds: v.array(v.id('requests')) },
  handler: async (ctx, { requestIds }) => {
    for (const requestId of requestIds) await ctx.db.patch('requests', requestId, { agentToldAt: Date.now() });
  },
});

const MAX_TOGETHER = 20;
const idsIn = (id: string) => [...new Set(id.split(',').map((each) => each.trim()))].slice(0, MAX_TOGETHER);

export const awaited = internalMutation({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    for (const each of idsIn(id)) {
      const requestId = ctx.db.normalizeId('requests', each);
      const checkId = ctx.db.normalizeId('checks', each);
      if (requestId) await ctx.db.patch('requests', requestId, { awaitedAt: Date.now() });
      if (checkId) await ctx.db.patch('checks', checkId, { awaitedAt: Date.now() });
    }
  },
});

export const actions = internalQuery({
  args: { personId: v.id('people'), agent },
  handler: async (ctx, { personId, agent: calling }) => {
    const person = await ctx.db.get('people', personId);
    if (!person) return [];
    const usable = await usableActions(ctx, person, calling);
    return await Promise.all(
      usable.map(async ({ tool, action, name }) => ({
        name,
        ...(tool.kind === 'table'
          ? { title: action.title, description: `${action.description} ${await saidBy(ctx, tool)}` }
          : {
              title: `${tool.name}: ${action.title}`,
              description: [action.description, limitAdvice(action)].filter(Boolean).join(' '),
            }),
        inputSchema: JSON.stringify(schemaWithWhy(action)),
        isLook: action.level === 'look',
      })),
    );
  },
});

const fieldsToFind = (tool: Doc<'tools'>, actions: Doc<'actions'>[]) => [
  { text: `${tool.slug} ${tool.name}`, weight: 4 },
  { text: [tool.words ?? '', ...(tool.examples ?? [])].join(' '), weight: 3 },
  { text: actions.flatMap(({ title, description }) => [title, description]).join(' '), weight: 2 },
  { text: tool.description, weight: 2 },
];

const lockedAdvice = {
  look: 'If you look this up to change something in this tool, ask for that change instead: it covers the look-up, and missing values are fine',
  change: 'Missing values are fine: the yes also covers looking up the same thing in this tool',
} satisfies Record<Level, string>;

function limitAdvice(action: Doc<'actions'>) {
  if (action.check !== 'limit') return null;
  if (!action.limit) return 'The owner decides about each one, until there is a limit again.';
  return `Goes ahead ${wordsOfLimit(action)}, with "${action.limit.field}" as a plain number like 14.20. Above that the answer says who has to say yes. Do not split it, smaller parts are added together.`;
}

function ruleWords({ tool, action, held, name, rule }: AgentAction, person: string, owner: string) {
  if (action.check === 'people' && rule === 'never') {
    return `for people only, AI apps can't do it. ${covers(held, action.level) ? `${person} can do it in the browser` : `${owner} decides who can do it in the browser`}`;
  }
  const words = {
    run: limitAdvice(action) ?? 'runs directly',
    ask: `runs after an OK from ${person}`,
    never: `turned off for AI apps by ${person}, not by the owner. Only ${person} can turn it on again: ${appLink(`/tools/${tool.slug}`)}`,
    locked: `locked. ${owner} decides. Call request_access with level "${action.level}", action "${name}" and the input you know, so ${owner} can allow just this once. ${lockedAdvice[action.level]}`,
    disabled: `turned off for everyone. ${owner}, who runs ${marked(tool).name}, can turn it on`,
    unavailable: 'not available right now',
  } satisfies Record<AgentAction['rule'], string>;
  return words[rule];
}

function actionCard(each: AgentAction, person: string, owner: string) {
  const { action, name, usable, rule } = each;
  return {
    action: name,
    title: action.title,
    level: action.level,
    usable,
    now: ruleWords(each, person, owner),
    ...(usable ? { input: schemaWithWhy(action) } : {}),
    ...(rule === 'locked' ? { input: readSchema(action.inputSchema) } : {}),
  };
}

export const find = internalQuery({
  args: { personId: v.id('people'), agent, words: v.string() },
  handler: async (ctx, { personId, agent: calling, words }): Promise<string> => {
    const person = await ctx.db.get('people', personId);
    if (!person) return '[]';
    const wanted = termsOf(words);
    const access = await accessOf(ctx, person);
    const near = (await visibleTools(ctx)).filter(
      (tool) => !isOthersTable(tool, person) || access.has(tool._id) || scoreOf(wanted, fieldsToFind(tool, [])) > 0,
    );
    const tools = await toolsForAgent(ctx, { person, agent: calling, tools: near });
    const rows = tools.map(({ tool, held, actions }) => {
      const enabled = actions.filter(({ action }) => action.enabled).map(({ action }) => action);
      return { tool, held, actions, score: scoreOf(wanted, fieldsToFind(tool, enabled)) };
    });
    const matching = rows.filter(({ score }) => score > 0);
    const ranked = (matching.length > 0 ? matching : rows).sort((a, b) => b.score - a.score);
    const found = toolsThenTables(person, ranked, MOST_FOUND);
    const cards = await Promise.all(
      found.map(async ({ tool, held, actions }) => {
        const owner = (await nameOf(ctx, tool.ownerId)) ?? 'The owner';
        return {
          tool: tool.slug,
          name: marked(tool).name,
          description: tool.kind === 'table' ? await saidBy(ctx, tool) : tool.description,
          access: held ? `open: ${levelWords[held]}` : 'locked',
          decides: owner,
          actions: actions.map((each) => actionCard(each, person.name, owner)),
        };
      }),
    );
    return JSON.stringify(cards, null, 2);
  },
});

async function triedAction(
  ctx: QueryCtx,
  args: { person: Doc<'people'>; agent: Agent; tool: Doc<'tools'>; attempt: { name: string; input: string } },
) {
  const { person, agent: calling, tool, attempt } = args;
  const found = await findAction(ctx, { person, agent: calling }, attempt.name);
  if (found?.tool._id !== tool._id) refuse(`There is no action called "${attempt.name}" in ${marked(tool).name}.`);
  const { action } = found;
  const { input } = splitWhy(action, attempt.input);
  const wrong = wrongIn(action.inputSchema, input);
  if (wrong) refuse(`${wrong} Nothing was asked yet. Send it again with this put right, or without this field.`);
  const place = { personId: person._id, actionId: action._id, door: 'agent' as const };
  const rule = await ruleOn(ctx, { ...place, agent: calling, input });
  if (!rule.allowed && !rule.locked) refuse(`${rule.problem} So nothing was asked.`);
  return { action, input, agent: calling };
}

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
    if (!tool || ['draft', 'removed'].includes(tool.status))
      refuse(`There is no tool called "${slug}". Use find_tools to see all tools.`);
    const tried = attempt && (await triedAction(ctx, { person, agent: calling, tool, attempt }));
    const { requestId, outcome } = await askFor(ctx, {
      person,
      tool,
      level: wanted,
      reason,
      agent: calling.name,
      attempt: tried,
    });
    const request = (await ctx.db.get('requests', requestId)) ?? refuse('This request no longer exists.');
    return {
      requestId,
      link: appLink(`/requests/${requestId}`),
      said: await askedWords(ctx, { request, tool, person }, outcome),
      canAlsoChange:
        wanted === 'look' && (await actionsOf(ctx, tool._id)).some((each) => each.enabled && each.level === 'change'),
      missing: tried ? gapWords(gapsIn(tried.action.inputSchema, tried.input)) : '',
    };
  },
});

export type Progress =
  | { type: 'missing' }
  | { type: 'waiting'; text: string; labels?: string[]; message?: string; isFirst?: boolean }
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
    `${by} opened ${marked(tool).name}: ${levelWords[opened]}. This stays open.`,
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

async function requestProgress(ctx: QueryCtx, request: Doc<'requests'>, agent?: Agent): Promise<Progress> {
  const news = await requestNews(ctx, request, agent);
  if (news) return news;
  const tool = await ctx.db.get('tools', request.toolId);
  if (!tool) return { type: 'decided', ok: false, text: 'This tool no longer exists.' };
  return { type: 'decided', ok: true, text: await openedText(ctx, request, tool) };
}

async function checkProgress(ctx: QueryCtx, check: Doc<'checks'>, label: string): Promise<Progress> {
  const call = await ctx.db.get('calls', check.callId);
  const person = await nameOf(ctx, check.personId);
  if (check.status === 'waiting') {
    return {
      type: 'waiting',
      text: `${person} has not decided yet.`,
      labels: [label],
      message: await messageFor(ctx, check, label),
      isFirst: check.awaitedAt === undefined,
    };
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

type Awaited = { label: string; progress: Exclude<Progress, { type: 'missing' }> };

async function awaitedBy(
  ctx: QueryCtx,
  { personId, agent: calling, id }: { personId: Id<'people'>; agent: Agent; id: string },
): Promise<Awaited | null> {
  const requestId = ctx.db.normalizeId('requests', id);
  const request = requestId && (await ctx.db.get('requests', requestId));
  if (request?.personId === personId) {
    const tool = await ctx.db.get('tools', request.toolId);
    const label = `Request for ${tool ? marked(tool).name : 'a tool'}`;
    const progress = await requestProgress(ctx, request, calling);
    if (progress.type === 'missing') return null;
    if (progress.type === 'waiting') {
      const message = `${progress.text} The request is here: ${appLink(`/requests/${request._id}`)}`;
      return { label, progress: { ...progress, message, isFirst: request.awaitedAt === undefined } };
    }
    return { label, progress: request.status === 'waiting' ? progress : { ...progress, requestId: request._id } };
  }
  const checkId = ctx.db.normalizeId('checks', id);
  const check = checkId && (await ctx.db.get('checks', checkId));
  if (check?.personId !== personId) return null;
  const action = await ctx.db.get('actions', check.actionId);
  const label = action ? labelOf(action, readInput(check.input ?? '{}')) : 'A change';
  const progress = await checkProgress(ctx, check, label);
  return progress.type === 'missing' ? null : { label, progress };
}

function together(found: Awaited[]): Progress {
  const text = found.map(({ label, progress }) => `${label}: ${progress.text}`).join('\n');
  const waiting = found.flatMap(({ progress }) => (progress.type === 'waiting' ? [progress] : []));
  if (waiting.length === 0) {
    return { type: 'decided', ok: found.some(({ progress }) => progress.type === 'decided' && progress.ok), text };
  }
  return {
    type: 'waiting',
    text,
    labels: waiting.flatMap(({ labels = [] }) => labels),
    message: waiting.find(({ message }) => message !== undefined)?.message,
    isFirst: waiting.some(({ isFirst }) => isFirst),
  };
}

export const progress = internalQuery({
  args: { personId: v.id('people'), agent, id: v.string() },
  handler: async (ctx, { id, ...caller }): Promise<Progress> => {
    const awaiting = await Promise.all(idsIn(id).map((each) => awaitedBy(ctx, { ...caller, id: each })));
    const found = awaiting.filter((each) => each !== null);
    if (found.length === 0) return { type: 'missing' };
    return found.length === 1 ? found[0].progress : together(found);
  },
});
