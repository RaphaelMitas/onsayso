import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { accessOf, covers, levelIn } from './lib/access';
import { hasAll, scoreOf, termsOf } from './lib/ownWords';
import { nameOf } from './lib/present';
import { toolsThenTables } from './lib/tableWords';
import { canDecide, log, requirePerson, requireToolRunner, runsTool } from './lib/viewer';
import { homeCards, visibleTools } from './tools';

const MAX_EACH = 6;
const MOST_ON_PAGE = { tools: 50, tables: 20 };
const MOST_AT_ONCE = { tools: MAX_EACH, tables: 3 };
const MAX_ACTIONS_FOUND = 40;
const MAX_GROUPS = 1000;
const MAX_REQUESTS = 200;
const MAX_WORDS = 300;
const MAX_EXAMPLES = 3;
const MAX_EXAMPLE = 200;
const ACTION_WEIGHT = 2;
const PROBLEM_WORDS = ['ticket', 'problem', 'issue', 'incident', 'fault'];
const REPORTS = /^(create|open|report|raise|file|add|submit)\b/i;

async function actionsLike(ctx: QueryCtx, terms: string[]) {
  return await ctx.db
    .query('actions')
    .withSearchIndex('search_title', (q) =>
      q.search('title', terms.join(' ')).eq('enabled', true).eq('ofTable', undefined),
    )
    .take(MAX_ACTIONS_FOUND);
}

async function toolsLike(ctx: QueryCtx, person: Doc<'people'>, terms: string[], most: typeof MOST_ON_PAGE) {
  const active = await visibleTools(ctx);
  const access = await accessOf(ctx, person);
  const actions = (await actionsLike(ctx, terms)).filter(({ title }) => scoreOf(terms, [{ text: title, weight: 1 }]));
  const ranked = active
    .map((tool) => {
      const own = scoreOf(terms, [
        { text: tool.name, weight: 4 },
        { text: [tool.words ?? '', ...(tool.examples ?? [])].join(' '), weight: 3 },
        { text: tool.description, weight: 2 },
      ]);
      const isDoing = actions.some((action) => action.toolId === tool._id);
      return { tool, held: levelIn(access.get(tool._id)), score: own + (isDoing ? ACTION_WEIGHT : 0) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name));
  const byId = new Map(active.map((tool) => [tool._id, tool]));
  const found = actions.flatMap((action) => {
    const tool = byId.get(action.toolId);
    return tool ? [{ action, tool }] : [];
  });
  return { ranked: toolsThenTables(person, ranked, most), actions: found };
}

async function groupsLike(ctx: QueryCtx, terms: string[]) {
  const groups = await ctx.db
    .query('groups')
    .withIndex('by_status', (q) => q.eq('status', 'active'))
    .take(MAX_GROUPS);
  return groups.filter((group) => hasAll(terms, group.name)).slice(0, MAX_EACH);
}

async function peopleLike(ctx: QueryCtx, terms: string[]) {
  return await ctx.db
    .query('people')
    .withSearchIndex('search_name', (q) => q.search('name', terms.join(' ')).eq('status', 'active'))
    .take(MAX_EACH);
}

async function requestsLike(ctx: QueryCtx, person: Doc<'people'>, terms: string[]) {
  const mine = await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id))
    .order('desc')
    .take(MAX_REQUESTS);
  const waiting = await ctx.db
    .query('requests')
    .withIndex('by_status', (q) => q.eq('status', 'waiting'))
    .take(MAX_REQUESTS);
  const found: { id: Id<'requests'>; person: string | null; tool: string; status: Doc<'requests'>['status'] }[] = [];
  for (const request of [...waiting.filter(({ personId }) => personId !== person._id), ...mine]) {
    if (found.length === MAX_EACH) break;
    const tool = await ctx.db.get('tools', request.toolId);
    if (!tool) continue;
    const isMine = request.personId === person._id;
    if (!isMine && !(await canDecide(ctx, person, { request, tool }))) continue;
    const asker = await ctx.db.get('people', request.personId);
    if (asker?.status !== 'active' || !hasAll(terms, `${asker.name} ${tool.name} ${request.reason}`)) continue;
    found.push({ id: request._id, person: isMine ? null : asker.name, tool: tool.name, status: request.status });
  }
  return found;
}

export const tools = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    const person = await requirePerson(ctx);
    const terms = termsOf(text);
    if (terms.length === 0) return [];
    const { ranked } = await toolsLike(ctx, person, terms, MOST_ON_PAGE);
    return await homeCards(
      ctx,
      person,
      ranked.map(({ tool }) => tool),
    );
  },
});

export const everything = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    const person = await requirePerson(ctx);
    const terms = termsOf(text);
    if (terms.length === 0) return { tools: [], actions: [], groups: [], people: [], requests: [] };
    const { ranked, actions } = await toolsLike(ctx, person, terms, MOST_AT_ONCE);
    return {
      tools: await Promise.all(
        ranked.map(async ({ tool, held }) => ({
          slug: tool.slug,
          name: tool.name,
          description: tool.description,
          level: held,
          owner: await nameOf(ctx, tool.ownerId),
          runs: runsTool(person, tool),
        })),
      ),
      actions: actions.slice(0, MAX_EACH).map(({ action, tool }) => ({
        id: action._id,
        title: action.title,
        tool: { slug: tool.slug, name: tool.name },
      })),
      groups: (await groupsLike(ctx, terms)).map(({ _id, name, source }) => ({ id: _id, name, source })),
      people: person.isAdmin
        ? (await peopleLike(ctx, terms)).map(({ _id, name, team }) => ({ id: _id, name, team: team ?? null }))
        : [],
      requests: await requestsLike(ctx, person, terms),
    };
  },
});

export const helpDesk = query({
  args: {},
  handler: async (ctx) => {
    const access = await accessOf(ctx, await requirePerson(ctx));
    const reports = (await actionsLike(ctx, PROBLEM_WORDS)).filter(
      ({ toolId, title, level }) =>
        level === 'change' && REPORTS.test(title) && covers(levelIn(access.get(toolId)), 'change'),
    );
    for (const { title, toolId } of reports) {
      const tool = await ctx.db.get('tools', toolId);
      if (tool?.status === 'active') return { title, tool: { slug: tool.slug, name: tool.name } };
    }
    return null;
  },
});

export const describe = mutation({
  args: { toolId: v.id('tools'), words: v.string(), examples: v.array(v.string()) },
  handler: async (ctx, { toolId, ...args }) => {
    const { person } = await requireToolRunner(ctx, toolId);
    const words = args.words.trim().slice(0, MAX_WORDS);
    const examples = args.examples
      .map((example) => example.trim().slice(0, MAX_EXAMPLE))
      .filter(Boolean)
      .slice(0, MAX_EXAMPLES);
    await ctx.db.patch('tools', toolId, {
      words: words || undefined,
      examples: examples.length ? examples : undefined,
    });
    const detail = 'Changed the words people find it by and the example requests';
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail });
  },
});
