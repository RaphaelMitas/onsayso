import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { freeSlug } from './cloud';
import { levelOn } from './lib/access';
import { agoWords } from './lib/describe';
import { browser, countSoon, recordCall } from './lib/gateway';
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
import type { Plan } from './lib/tableWork';
import { planFor, tableActions } from './lib/tableWork';
import { requireTableWords } from './lib/tableWords';
import { log, requirePerson, requireToolRunner } from './lib/viewer';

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

const shapeOf = (table: Table) => ({ columns: table.columns, naming: namingIn(table) });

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
      table: { ...shapeOf(table), version: 1, pastedAt: Date.now(), pastedBy: person._id },
    });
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
    await openForOwner(ctx, { actor: person, owner: person, toolId, hasItAnyway: true });
    return { slug };
  },
});

async function requireTableRunner(ctx: QueryCtx, toolId: Id<'tools'>) {
  const { person, tool } = await requireToolRunner(ctx, toolId);
  return { person, tool, table: tool.table ?? refuse(NO_TABLE) };
}

async function requireEditor(ctx: QueryCtx, toolId: Id<'tools'>) {
  const found = await requireTableRunner(ctx, toolId);
  const isOpen = (await levelOn(ctx, found.person, found.tool)) === 'change';
  return isOpen ? found : refuse(`${found.tool.name} is not open for you to change.`);
}

export const replace = mutation({
  args: { toolId: v.id('tools'), seen: v.number(), ...content },
  handler: async (ctx, { toolId, seen, ...next }): Promise<void> => {
    const { person, table } = await requireEditor(ctx, toolId);
    if (table.version !== seen) refuse('The table changed while you were looking. Check the differences again.');
    requireContent(next);
    const before = { ...table, rows: (await rowsOf(ctx, toolId)).map(({ cells }) => cells) };
    const words = differenceWords(differences(before, next));
    if (!words) refuse('This is what the table already says.');
    await removeRows(ctx, toolId);
    await insertRows(ctx, toolId, next.rows);
    await ctx.db.patch('tools', toolId, {
      table: { ...shapeOf(next), version: table.version + 1, pastedAt: Date.now(), pastedBy: person._id },
    });
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: `Pasted a newer version: ${words}` });
  },
});

export const clear = mutation({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<void> => {
    const { person, table } = await requireTableRunner(ctx, toolId);
    await removeRows(ctx, toolId);
    await ctx.db.patch('tools', toolId, { table: { ...table, columns: [], naming: 0, version: table.version + 1 } });
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: 'Deleted everything in the table' });
  },
});

type Row = Doc<'tableRows'>;

const rowsWith = (rows: Row[], row: Row | null, cells: string[]) => [
  ...rows.filter(({ _id }) => _id !== row?._id).map((each) => each.cells),
  cells,
];

type Writing = { tool: Doc<'tools'>; rows: Row[]; row: Row | null; cells: string[] | null };

async function write(ctx: MutationCtx, { tool, rows, row, cells }: Writing) {
  const table = tool.table ?? refuse(NO_TABLE);
  if (row && cells) {
    await ctx.db.patch('tableRows', row._id, { cells, pasted: row.isNew ? undefined : (row.pasted ?? row.cells) });
  } else if (row) {
    await ctx.db.delete('tableRows', row._id);
  } else if (cells) {
    const position = (rows.at(-1)?.position ?? -1) + 1;
    await ctx.db.insert('tableRows', { toolId: tool._id, position, cells, isNew: true });
  }
  await ctx.db.patch('tools', tool._id, { table: { ...table, version: table.version + 1 } });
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
    const cells = typed && typed.map((cell) => cell.trim());
    if (JSON.stringify(row?.cells ?? null) !== JSON.stringify(seen)) {
      refuse('This row changed while you were looking. Close this and open it again.');
    }
    if (cells && !cells[naming]) refuse(`Every row needs something in ${columns[naming]}.`);
    if (cells) requireContent({ columns, rows: rowsWith(rows, row, cells) });
    await write(ctx, { tool, rows, row, cells });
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

export async function planOn(ctx: QueryCtx, { tool, remoteName, input }: Task): Promise<{ rows: Row[]; plan: Plan }> {
  const { columns, naming } = tool.table ?? refuse(NO_TABLE);
  const rows = await rowsOf(ctx, tool._id);
  const plan = planFor(remoteName, { columns, naming, rows, input: readInput(input) });
  const { row, cells } = (plan.ok && plan.write) || {};
  const problem = cells ? problemIn({ columns, rows: rowsWith(rows, row ?? null, cells) }) : null;
  return { rows, plan: problem ? { ok: false, problem } : plan };
}

export const run = internalMutation({
  args: { toolId: v.id('tools'), remoteName: v.string(), input: v.string() },
  handler: async (ctx, { toolId, remoteName, input }): Promise<Outcome> => {
    const tool = await ctx.db.get('tools', toolId);
    if (!tool?.table) return { ok: false, problem: 'This table no longer exists.' };
    const { rows, plan } = await planOn(ctx, { tool, remoteName, input });
    if (!plan.ok) return plan;
    if (plan.write) {
      await write(ctx, { tool, rows, ...plan.write });
      return { ok: true, text: plan.text };
    }
    const by = await nameOf(ctx, tool.table.pastedBy);
    return { ok: true, text: `${tool.name}, pasted by ${by} ${agoWords(tool.table.pastedAt)}. ${plan.text}` };
  },
});
