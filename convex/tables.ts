import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { freeSlug } from './cloud';
import { levelOn } from './lib/access';
import { agoWords } from './lib/describe';
import { fold } from './lib/matching';
import { readInput } from './lib/input';
import { openForOwner } from './lib/openAccess';
import type { Outcome } from './lib/outcome';
import { nameOf } from './lib/present';
import { isPublicDemo } from './lib/publicDemo';
import { refuse } from './lib/refuse';
import { ownedTools } from './lib/successors';
import type { Table } from './lib/table';
import { differences, differenceWords, namingIn, sizeWords, TABLE_LIMITS, tableProblem } from './lib/table';
import { planFor, tableActions } from './lib/tableWork';
import { log, requirePerson, requireToolRunner } from './lib/viewer';
import { actionsOf, visibleTools } from './tools';

const MAX_NAME = 60;
const MAX_TABLES = 20;
const DEMO_LIMITS = { rows: 100, letters: 20_000 };
const NO_TABLE = 'This tool is not a table.';

const content = { columns: v.array(v.string()), rows: v.array(v.array(v.string())) };

async function rowsOf(ctx: QueryCtx, toolId: Id<'tools'>) {
  return await ctx.db
    .query('tableRows')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId))
    .take(TABLE_LIMITS.rows);
}

async function insertRows(ctx: MutationCtx, toolId: Id<'tools'>, rows: string[][]) {
  for (const [position, cells] of rows.entries()) await ctx.db.insert('tableRows', { toolId, position, cells });
}

async function removeRows(ctx: MutationCtx, toolId: Id<'tools'>) {
  for (const { _id } of await rowsOf(ctx, toolId)) await ctx.db.delete('tableRows', _id);
}

function requireContent(table: Table) {
  const problem = tableProblem(table, isPublicDemo() ? DEMO_LIMITS : TABLE_LIMITS);
  if (problem) refuse(problem);
}

export const add = mutation({
  args: { name: v.string(), canChange: v.boolean(), ...content },
  handler: async (ctx, { name: typed, canChange, ...table }): Promise<{ slug: string }> => {
    const person = await requirePerson(ctx);
    const name = typed.trim();
    if (!name || name.length > MAX_NAME) refuse('Enter a short name.');
    requireContent(table);
    const same = (await visibleTools(ctx)).find((tool) => fold(tool.name) === fold(name));
    if (same) {
      const hint = same.ownerId === person._id ? 'Paste the newer version there, or choose' : 'Choose';
      refuse(`${await nameOf(ctx, same.ownerId)} already runs a tool called ${same.name}. ${hint} another name.`);
    }
    const own = (await ownedTools(ctx, person._id)).filter(({ kind }) => kind === 'table');
    if (own.length >= MAX_TABLES)
      refuse(`You already run ${MAX_TABLES} tables. Paste a newer version into one of them.`);
    const slug = await freeSlug(ctx, fold(name));
    const naming = namingIn(table);
    const toolId = await ctx.db.insert('tools', {
      slug,
      name,
      description: `A table with ${table.columns.join(', ')}.`,
      ownerId: person._id,
      kind: 'table',
      status: 'active',
      allowGroups: person.isAdmin,
      logInputs: true,
      browser: 'here',
      table: { columns: table.columns, naming, version: 1, pastedAt: Date.now(), pastedBy: person._id },
    });
    for (const action of tableActions({ columns: table.columns, naming })) {
      const isChange = action.level === 'change';
      await ctx.db.insert('actions', {
        ...action,
        toolId,
        remoteName: action.name,
        check: isChange ? 'always' : 'run',
        enabled: canChange || !isChange,
      });
    }
    await insertRows(ctx, toolId, table.rows);
    await log(ctx, {
      kind: 'tool.added',
      actorId: person._id,
      toolId,
      detail: `Pasted the table ${name}: ${sizeWords(table)}`,
    });
    await openForOwner(ctx, { actor: person, owner: person, toolId, hasItAnyway: true });
    return { slug };
  },
});

async function requireTableRunner(ctx: QueryCtx, toolId: Id<'tools'>) {
  const { person, tool } = await requireToolRunner(ctx, toolId);
  return { person, tool, table: tool.table ?? refuse(NO_TABLE) };
}

export const replace = mutation({
  args: { toolId: v.id('tools'), seen: v.number(), ...content },
  handler: async (ctx, { toolId, seen, ...next }): Promise<void> => {
    const { person, tool, table } = await requireTableRunner(ctx, toolId);
    if ((await levelOn(ctx, person, tool)) !== 'change') refuse(`${tool.name} is not open for you to change.`);
    if (table.version !== seen) refuse('The table changed while you were looking. Check the differences again.');
    requireContent(next);
    const { columns, naming, version } = table;
    const before = { columns, naming, rows: (await rowsOf(ctx, toolId)).map(({ cells }) => cells) };
    const words = differenceWords(differences(before, next));
    if (!words) refuse('This is what the table already says.');
    await removeRows(ctx, toolId);
    await insertRows(ctx, toolId, next.rows);
    const fresh = { columns: next.columns, naming: namingIn(next) };
    await ctx.db.patch('tools', toolId, {
      table: { ...fresh, version: version + 1, pastedAt: Date.now(), pastedBy: person._id },
    });
    const wanted = tableActions(fresh);
    for (const { _id, name } of await actionsOf(ctx, toolId)) {
      const action = wanted.find((each) => each.name === name);
      if (!action) continue;
      const { description, inputSchema, confirmLabel } = action;
      await ctx.db.patch('actions', _id, { description, inputSchema, confirmLabel });
    }
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: `Pasted a newer version: ${words}` });
  },
});

export const clear = mutation({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<void> => {
    const { person, table } = await requireTableRunner(ctx, toolId);
    await removeRows(ctx, toolId);
    await ctx.db.patch('tools', toolId, { table: { ...table, version: table.version + 1 } });
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: 'Deleted all rows of the table' });
  },
});

export const get = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const person = await requirePerson(ctx);
    const tool = await ctx.db.get('tools', toolId);
    if (!tool?.table || !(await levelOn(ctx, person, tool))) return null;
    const { columns, naming, version, pastedAt, pastedBy } = tool.table;
    return {
      columns,
      naming,
      version,
      pastedAt,
      pastedBy: await nameOf(ctx, pastedBy),
      rows: (await rowsOf(ctx, toolId)).map(({ _id, cells, pasted, isNew }) => ({
        id: _id,
        cells,
        pasted: pasted ?? null,
        isNew: isNew === true,
      })),
    };
  },
});

type Task = { tool: Doc<'tools'>; remoteName: string; input: string };

export async function planOn(ctx: QueryCtx, { tool, remoteName, input }: Task) {
  const { columns, naming } = tool.table ?? refuse(NO_TABLE);
  const rows = await rowsOf(ctx, tool._id);
  return { rows, plan: planFor(remoteName, { columns, naming, rows, input: readInput(input) }) };
}

export const run = internalMutation({
  args: { toolId: v.id('tools'), remoteName: v.string(), input: v.string() },
  handler: async (ctx, { toolId, remoteName, input }): Promise<Outcome> => {
    const tool = await ctx.db.get('tools', toolId);
    if (!tool?.table) return { ok: false, problem: 'This table no longer exists.' };
    const { rows, plan } = await planOn(ctx, { tool, remoteName, input });
    if (!plan.ok) return plan;
    const { change, add: cells, text } = plan;
    if (change) {
      const pasted = change.row.isNew ? undefined : (change.row.pasted ?? change.row.cells);
      await ctx.db.patch('tableRows', change.row._id, { cells: change.cells, pasted });
    }
    if (cells)
      await ctx.db.insert('tableRows', { toolId, position: (rows.at(-1)?.position ?? -1) + 1, cells, isNew: true });
    if (change || cells) {
      await ctx.db.patch('tools', toolId, { table: { ...tool.table, version: tool.table.version + 1 } });
      return { ok: true, text };
    }
    const by = await nameOf(ctx, tool.table.pastedBy);
    return { ok: true, text: `${tool.name}, pasted by ${by} ${agoWords(tool.table.pastedAt)}. ${text}` };
  },
});
