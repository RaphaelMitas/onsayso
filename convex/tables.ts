import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { isSamePlace } from './checks';
import { freeSlug } from './cloud';
import { levelOn } from './lib/access';
import { agoWords } from './lib/describe';
import { browser, checkOf, countSoon, recordCall } from './lib/gateway';
import { fold } from './lib/matching';
import { readInput } from './lib/input';
import type { Outcome } from './lib/outcome';
import { nameOf } from './lib/present';
import { isPublicDemo } from './lib/publicDemo';
import { refuse } from './lib/refuse';
import { ownedTools } from './lib/successors';
import type { Table } from './lib/table';
import { namingIn, sizeWords, TABLE_LIMITS, tableProblem, tidy } from './lib/table';
import type { Plan } from './lib/tableWork';
import { planFor, tableActions } from './lib/tableWork';
import { marked, requireTableWords } from './lib/tableWords';
import { log, requirePerson, requireToolRunner, runsTool } from './lib/viewer';

const MAX_TABLES = 10;
const DEMO_LIMITS = { rows: 100, letters: 20_000 };
export const DID_NOT_FIT = 'This did not fit what is in the table, so nothing was done.';

const content = { columns: v.array(v.string()), rows: v.array(v.array(v.string())) };

async function rowsOf(ctx: QueryCtx, toolId: Id<'tools'>) {
  return await ctx.db
    .query('tableRows')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId))
    .take(TABLE_LIMITS.rows);
}

async function tableOf(ctx: QueryCtx, toolId: Id<'tools'>) {
  const table = await ctx.db
    .query('tables')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId))
    .unique();
  return table ?? refuse('This tool is not a table.');
}

async function insertRows(ctx: MutationCtx, toolId: Id<'tools'>, rows: string[][]) {
  for (const [position, cells] of rows.entries()) await ctx.db.insert('tableRows', { toolId, position, cells });
}

async function removeRows(ctx: MutationCtx, toolId: Id<'tools'>) {
  for (const { _id } of await rowsOf(ctx, toolId)) await ctx.db.delete('tableRows', _id);
}

const pastedNow = (table: Table, person: Doc<'people'>) => ({
  columns: table.columns,
  naming: namingIn(table),
  pastedAt: Date.now(),
  pastedBy: person._id,
  changes: 0,
});

const problemIn = (table: Table) => tableProblem(table, isPublicDemo() ? DEMO_LIMITS : TABLE_LIMITS);

function requireContent(table: Table) {
  const problem = problemIn(table);
  if (problem) refuse(problem);
}

export const add = mutation({
  args: { name: v.string(), description: v.string(), ...content },
  handler: async (ctx, { name: typed, description: purpose, ...table }): Promise<{ slug: string }> => {
    const person = await requirePerson(ctx);
    requireContent(table);
    const { name, description } = await requireTableWords(ctx, { name: typed, description: purpose });
    const own = (await ownedTools(ctx, person._id)).filter(({ kind }) => kind === 'table');
    if (own.length >= MAX_TABLES)
      refuse(`You already run ${MAX_TABLES} tables. Paste a newer version into one of them.`);
    const slug = await freeSlug(ctx, fold(name));
    const toolId = await ctx.db.insert('tools', {
      slug,
      name,
      description,
      ownerId: person._id,
      kind: 'table',
      status: 'active',
      allowGroups: person.isAdmin,
      logInputs: true,
      browser: 'here',
    });
    await ctx.db.insert('tables', { ...pastedNow(table, person), toolId });
    for (const action of tableActions) {
      await ctx.db.insert('actions', {
        ...action,
        toolId,
        remoteName: action.name,
        check: action.level === 'change' ? 'always' : 'run',
        enabled: true,
        ofTable: true,
      });
    }
    await insertRows(ctx, toolId, table.rows);
    await log(ctx, {
      kind: 'tool.added',
      actorId: person._id,
      toolId,
      detail: `Pasted the table ${name}: ${sizeWords(table)}`,
    });
    const subject = { type: 'person' as const, id: person._id };
    await ctx.db.insert('grants', { toolId, subject, level: 'change', openedBy: person._id });
    return { slug };
  },
});

async function requireEditor(ctx: QueryCtx, toolId: Id<'tools'>) {
  const { person, tool } = await requireToolRunner(ctx, toolId);
  if ((await levelOn(ctx, person, tool)) !== 'change') refuse(`${tool.name} is not open for you to change.`);
  return { person, tool, table: await tableOf(ctx, toolId) };
}

export const replace = mutation({
  args: { toolId: v.id('tools'), seen: v.object({ pastedAt: v.number(), changes: v.number() }), ...content },
  handler: async (ctx, { toolId, seen, ...next }): Promise<void> => {
    const { person, table } = await requireEditor(ctx, toolId);
    if (table.pastedAt !== seen.pastedAt || table.changes !== seen.changes) {
      refuse('The table changed while you were looking. Check the differences again.');
    }
    requireContent(next);
    await removeRows(ctx, toolId);
    await insertRows(ctx, toolId, next.rows);
    await ctx.db.patch('tables', table._id, pastedNow(next, person));
    const detail = `Pasted a newer version: ${sizeWords(next)}`;
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail });
  },
});

export const clear = mutation({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<void> => {
    const { person } = await requireToolRunner(ctx, toolId);
    const { _id, changes } = await tableOf(ctx, toolId);
    await removeRows(ctx, toolId);
    await ctx.db.patch('tables', _id, { columns: [], naming: 0, changes: changes + 1 });
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: 'Deleted everything in the table' });
  },
});

type Row = Doc<'tableRows'>;
type Writing = { table: Doc<'tables'>; rows: Row[]; row: Row | null; cells: string[] | null };

function problemWith({ table: { columns, naming }, rows, row, cells }: Writing) {
  if (!cells) return null;
  if (!cells[naming]) return `Every row needs something in ${columns[naming]}.`;
  const others = rows.filter(({ _id }) => _id !== row?._id).map((each) => each.cells);
  return problemIn({ columns, rows: [...others, cells] });
}

async function write(ctx: MutationCtx, { table, rows, row, cells }: Writing) {
  if (row && cells) {
    await ctx.db.patch('tableRows', row._id, { cells, pasted: row.pasted ?? row.cells });
  } else if (row) {
    await ctx.db.delete('tableRows', row._id);
  } else if (cells) {
    const position = (rows.at(-1)?.position ?? -1) + 1;
    await ctx.db.insert('tableRows', { toolId: table.toolId, position, cells });
  }
  await ctx.db.patch('tables', table._id, { changes: table.changes + 1 });
}

function editWords(columns: string[], before: string[] | null, after: string[] | null) {
  const title = before && after ? 'Change a row' : after ? 'Add a row' : 'Delete a row';
  const fields = columns.flatMap((column, index) => {
    const [from = '', to = ''] = [before?.[index], after?.[index]];
    if (from === to) return [];
    return [[column, before && after ? `${from || 'empty'}, now ${to || 'empty'}` : from || to]];
  });
  return { title, input: Object.fromEntries(fields) };
}

export const edit = mutation({
  args: {
    toolId: v.id('tools'),
    rowId: v.union(v.id('tableRows'), v.null()),
    seen: v.union(v.array(v.string()), v.null()),
    cells: v.union(v.array(v.string()), v.null()),
  },
  handler: async (ctx, { toolId, rowId, seen, cells: typed }): Promise<void> => {
    const { person, tool, table } = await requireEditor(ctx, toolId);
    const { columns, naming } = table;
    const rows = await rowsOf(ctx, toolId);
    const row = rows.find(({ _id }) => _id === rowId) ?? null;
    const cells = typed && typed.map(tidy);
    if (JSON.stringify(row?.cells ?? null) !== JSON.stringify(seen)) {
      refuse('This row changed while you were looking. Close this and open it again.');
    }
    const problem = problemWith({ table, rows, row, cells });
    if (problem) refuse(problem);
    await write(ctx, { table, rows, row, cells });
    const { title, input } = editWords(columns, row?.cells ?? null, cells);
    const name = row?.cells[naming] ?? cells?.[naming];
    const callId = await recordCall(ctx, {
      personId: person._id,
      tool,
      title,
      agent: browser,
      door: 'browser',
      input: JSON.stringify({ row: name, ...input }),
      status: 'done',
    });
    await countSoon(ctx, callId);
  },
});

export const get = query({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const person = await requirePerson(ctx);
    const tool = await ctx.db.get('tools', toolId);
    const level = tool?.kind === 'table' && (await levelOn(ctx, person, tool));
    if (!level) return null;
    const { columns, naming, changes, pastedAt, pastedBy } = await tableOf(ctx, toolId);
    const canEdit = level === 'change' && runsTool(person, tool);
    return {
      canEdit,
      changes,
      columns,
      naming,
      pastedAt,
      pastedBy: await nameOf(ctx, pastedBy),
      rows: (await rowsOf(ctx, toolId)).map(({ _id, cells, pasted }) => ({
        id: _id,
        cells,
        pasted: (canEdit && pasted) || null,
      })),
    };
  },
});

type Task = { tool: Doc<'tools'>; remoteName: string; input: string };

export async function planOn(ctx: QueryCtx, { tool, remoteName, input }: Task) {
  const table = await tableOf(ctx, tool._id);
  const rows = await rowsOf(ctx, tool._id);
  const wanted = planFor(remoteName, { ...table, rows, input: readInput(input) });
  const writing = wanted.ok && wanted.write && { table, rows, ...wanted.write };
  const problem = writing ? problemWith(writing) : null;
  const plan: Plan = problem ? { ok: false, problem } : wanted;
  return {
    table,
    plan,
    writing,
    place: { pastedAt: table.pastedAt, rowId: (writing && writing.row?._id) || undefined },
  };
}

export const run = internalMutation({
  args: { callId: v.id('calls'), toolId: v.id('tools'), remoteName: v.string(), input: v.string() },
  handler: async (ctx, { callId, toolId, remoteName, input }): Promise<Outcome> => {
    const cannot = (detail: string): Outcome => ({ ok: false, problem: DID_NOT_FIT, detail });
    const tool = await ctx.db.get('tools', toolId);
    if (!tool) return cannot('This table no longer exists.');
    const { table, plan, writing, place } = await planOn(ctx, { tool, remoteName, input });
    if (!plan.ok) return cannot(plan.problem);
    if (writing) {
      const check = await checkOf(ctx, callId);
      if (check && !isSamePlace(check.place, place)) return cannot('The table changed after the question was asked.');
      await write(ctx, writing);
      return { ok: true, text: plan.text };
    }
    const by = await nameOf(ctx, table.pastedBy);
    return { ok: true, text: `${marked(tool).name}, pasted by ${by} ${agoWords(table.pastedAt)}. ${plan.text}` };
  },
});
