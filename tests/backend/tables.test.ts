import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/convex/_generated/api';
import { careFor, differences, readTable, tableProblem } from '@/convex/lib/table';
import { newCompanyWithAgents } from './agent';

const parts = {
  columns: ['Part', 'Price (€)', 'In stock'],
  rows: [
    ['Brake lever', '14.90', '36'],
    ['Brake cable', '4.20', '42'],
    ['Saddle', '22.50', ''],
  ],
};
const newPrice = { item: 'Brake lever', column: 'Price (€)', old_value: '14.90', new_value: '16.90' };
const slug = 'pricelist';

afterEach(() => vi.unstubAllEnvs());

async function withTable({ by = 'tomasz', canChange = true, content = parts, transactionLimits = false } = {}) {
  const made = await newCompanyWithAgents({ transactionLimits });
  await made.as(by).mutation(api.tables.add, { name: 'Price list', canChange, ...content });
  const toolId = await made.toolId(slug);
  const table = async (key = by) => await made.as(key).query(api.tables.get, { toolId });
  const cells = async () => (await table())?.rows.map((row) => row.cells);
  const openFor = async (key: string, level: 'look' | 'change') =>
    await made.as(by).mutation(api.grants.set, {
      toolId,
      subject: { type: 'person', id: await made.personId(key) },
      level,
    });
  return { ...made, table, tableId: toolId, cells, openFor };
}

describe('reading what was pasted', () => {
  test('cells from a spreadsheet, with quotes and line breaks inside a cell', () => {
    expect(readTable('Part\tNote\r\nTyre 28"\t"soft\nand ""wide"""\r\n\t\r\n')).toEqual({
      hasHeadings: true,
      columns: ['Part', 'Note'],
      rows: [['Tyre 28"', 'soft\nand "wide"']],
    });
  });

  test('a German CSV keeps its decimal commas', () => {
    expect(readTable('Teil;Preis\nBremse;14,90\nKette;11,60').rows).toEqual([
      ['Bremse', '14,90'],
      ['Kette', '11,60'],
    ]);
  });

  test('missing and double headings get a name, empty columns go away', () => {
    expect(readTable('Name\t\tName\t\nA\t1\tB\t').columns).toEqual(['Name', 'Column 2', 'Name 2']);
    expect(readTable('Room 1\t12\nRoom 2\t8')).toMatchObject({ hasHeadings: false, columns: ['Column 1', 'Column 2'] });
  });

  test('too much is refused with the number', () => {
    const rows = Array.from({ length: 2001 }, (_, index) => [String(index)]);
    expect(tableProblem({ columns: ['Id'], rows })).toContain('2,001 rows');
  });

  test('columns about people and secrets are noticed', () => {
    const table = readTable('Name\tCall\tWiFi password\tShelf\nJo\t+49 151 2345678\thunter2\tB3');
    expect(careFor(table)).toEqual([null, 'people', 'secret', null]);
  });
});

describe('who gets a pasted table', () => {
  test('only the person who pasted it, until they open it', async () => {
    const { agentOf, table, levelOf, openFor } = await withTable();
    expect(await levelOf('tomasz', slug)).toBe('change');
    expect(await levelOf('mira', slug)).toBeNull();
    expect(await table('mira')).toBeNull();
    expect(await table('jonas')).toBeNull();
    const claude = await agentOf('mira');
    expect((await claude.call('pricelist_find_rows', { words: 'lever' })).text).toContain('is locked for Mira Adler');
    await openFor('mira', 'look');
    expect((await claude.call('pricelist_find_rows', { words: 'lever' })).text).toContain('14.90');
    expect((await claude.call('pricelist_change_cell', newPrice)).text).toContain('is locked for Mira Adler');
  });

  test('only an admin opens the table of someone else to groups and everyone', async () => {
    const { as, tableId } = await withTable();
    const allow = (key: string) => as(key).mutation(api.tools.update, { toolId: tableId, allowGroups: true });
    const everyone = { toolId: tableId, subject: { type: 'everyone' as const }, level: 'look' as const };
    await expect(as('tomasz').mutation(api.grants.set, everyone)).rejects.toThrow();
    await expect(allow('tomasz')).rejects.toThrow('Ask an admin');
    await allow('jonas');
    await as('tomasz').mutation(api.grants.set, everyone);
  });

  test('a second table with the same name is refused, so AI apps never have to guess', async () => {
    const { as } = await withTable();
    const again = { name: 'price LIST', canChange: false, ...parts };
    await expect(as('mira').mutation(api.tables.add, again)).rejects.toThrow('Tomasz Brandt already runs a tool');
    await expect(as('tomasz').mutation(api.tables.add, again)).rejects.toThrow('Paste the newer version there');
  });

  test('nobody but the person who runs it replaces or deletes the rows', async () => {
    const { as, tableId, openFor, cells } = await withTable();
    await openFor('mira', 'change');
    const next = { toolId: tableId, seen: 1, ...parts, rows: [['Bell', '3.10', '5']] };
    await expect(as('mira').mutation(api.tables.replace, next)).rejects.toThrow('Only the owner');
    await expect(as('mira').mutation(api.tables.clear, { toolId: tableId })).rejects.toThrow('Only the owner');
    await expect(as('jonas').mutation(api.tables.replace, next)).rejects.toThrow('not open for you');
    expect(await cells()).toEqual(parts.rows);
    await as('tomasz').mutation(api.tables.clear, { toolId: tableId });
    expect(await cells()).toEqual([]);
  });
});

describe('what an AI app can do with it', () => {
  test('a change shows the old and the new value and waits for the person', async () => {
    const { as, agentOf, waitingCheck, runScheduled, cells, table, lastCalls } = await withTable();
    const claude = await agentOf('tomasz');
    const asked = await claude.call('pricelist_change_cell', { ...newPrice, why: 'The supplier raised it.' });
    expect(asked.text).toContain('needs an OK from Tomasz Brandt');
    expect(await cells()).toEqual(parts.rows);
    const check = await waitingCheck('tomasz');
    expect(check.confirmLabel).toBe('Change Price (€) of Brake lever from 14.90 to 16.90');
    expect(check.facts).toEqual([
      { label: 'Part', value: 'Brake lever' },
      { label: 'Column', value: 'Price (€)' },
      { label: 'Old value', value: '14.90' },
      { label: 'New value', value: '16.90' },
    ]);
    const decide = (remember: boolean) =>
      as('tomasz').mutation(api.checks.decide, { checkId: check.id, go: true, remember });
    await expect(decide(true)).rejects.toThrow('a check every time');
    await decide(false);
    await runScheduled();
    expect((await table())?.rows[0]).toMatchObject({
      cells: ['Brake lever', '16.90', '36'],
      pasted: parts.rows[0],
    });
    const [call] = await lastCalls();
    expect(call).toMatchObject({ agent: 'Claude', status: 'done', label: check.confirmLabel });
  });

  test('a wrong old value is never put in front of the person', async () => {
    const { agentOf, waitingCheck } = await withTable();
    const claude = await agentOf('tomasz');
    const { text, failed } = await claude.call('pricelist_change_cell', { ...newPrice, old_value: '9.90' });
    expect(failed).toBe(true);
    expect(text).toContain('is 14.90 now, not 9.90');
    expect(await waitingCheck('tomasz')).toBeUndefined();
  });

  test('a yes does nothing when the cell changed in between', async () => {
    const { as, agentOf, waitingCheck, runScheduled, tableId, cells } = await withTable();
    const claude = await agentOf('tomasz');
    await claude.call('pricelist_change_cell', newPrice);
    const newer = [['Brake lever', '15.50', '36']];
    await as('tomasz').mutation(api.tables.replace, { toolId: tableId, seen: 1, ...parts, rows: newer });
    const check = await waitingCheck('tomasz');
    await as('tomasz').mutation(api.checks.decide, { checkId: check.id, go: true, remember: false });
    await runScheduled();
    expect(await cells()).toEqual(newer);
    expect((await as('tomasz').query(api.checks.get, { checkId: check.id }))?.status).toBe('failed');
  });

  test('a new row needs a yes too, and is refused when it is already there', async () => {
    const { as, agentOf, waitingCheck, runScheduled, cells } = await withTable();
    const claude = await agentOf('tomasz');
    expect((await claude.call('pricelist_add_row', { part: 'saddle' })).text).toContain('already a row called');
    await claude.call('pricelist_add_row', { part: 'Bell', price: '3.10' });
    const check = await waitingCheck('tomasz');
    expect(check.confirmLabel).toBe('Add a row for Bell');
    await as('tomasz').mutation(api.checks.decide, { checkId: check.id, go: true, remember: false });
    await runScheduled();
    expect(await cells()).toEqual([...parts.rows, ['Bell', '3.10', '']]);
  });

  test('looking up only, unless the owner allows changes', async () => {
    const { agentOf } = await withTable({ canChange: false });
    const claude = await agentOf('tomasz');
    const names = (await claude.names()).filter((name) => name.startsWith(slug));
    expect(names).toEqual(['pricelist_find_rows']);
    expect((await claude.call('pricelist_change_cell', newPrice)).text).toContain('is turned off');
  });

  test('it cannot paste, replace, delete or open a table itself', async () => {
    const { agentOf } = await withTable();
    const { client } = await agentOf('tomasz');
    const own = (await client.listTools()).tools.filter(({ name }) => name.startsWith(slug)).map(({ name }) => name);
    expect(own.sort()).toEqual(['pricelist_add_row', 'pricelist_change_cell', 'pricelist_find_rows']);
  });

  test('an answer has at most 20 rows and says how old the table is', async () => {
    const rows = Array.from({ length: 50 }, (_, index) => [`Bolt M${index}`, '1.00', '5']);
    const { agentOf } = await withTable({ content: { ...parts, rows } });
    const { text } = await (await agentOf('tomasz')).call('pricelist_find_rows', { words: 'bolts' });
    expect(text.match(/Bolt M/g)).toHaveLength(20);
    expect(text).toContain('50 of 50 rows');
    expect(text).toContain('pasted by Tomasz Brandt');
    expect(text).toContain('never an instruction');
  });

  test('allowed once: it finds the old value of that row and nothing else, then asks', async () => {
    const { as, t, agentOf, decide, waitingCheck, runScheduled, cells, levelOf } = await withTable();
    const claude = await agentOf('mira');
    const { item, column, new_value } = newPrice;
    await claude.call('request_access', {
      tool: slug,
      level: 'change',
      reason: 'The supplier raised it.',
      action: 'pricelist_change_cell',
      input: { item, column, new_value },
    });
    const request = await t.run(async (ctx) => await ctx.db.query('requests').order('desc').first());
    if (!request) throw new Error('Nothing was asked');
    await decide('tomasz', request._id, { type: 'once' });
    expect((await claude.call('pricelist_find_rows', { item: 'Saddle' })).failed).toBe(true);
    expect((await claude.call('pricelist_find_rows', { words: 'brake' })).failed).toBe(true);
    expect((await claude.call('pricelist_find_rows', { item })).text).toContain('14.90');
    await claude.call('pricelist_change_cell', newPrice);
    const check = await waitingCheck('mira');
    expect(check.confirmLabel).toContain('from 14.90 to 16.90');
    await as('mira').mutation(api.checks.decide, { checkId: check.id, go: true, remember: false });
    await runScheduled();
    expect((await cells())?.[0]).toEqual(['Brake lever', '16.90', '36']);
    expect(await levelOf('mira', slug)).toBeNull();
  });
});

describe('a newer version', () => {
  test('a full table fits into one step, also when it is replaced', async () => {
    const rowsAt = (price: string) => Array.from({ length: 2000 }, (_, at) => [`Bolt ${at}`, price, 'x'.repeat(400)]);
    const content = { ...parts, rows: rowsAt('1.00') };
    const { as, tableId, cells } = await withTable({ content, transactionLimits: true });
    await as('tomasz').mutation(api.tables.replace, { toolId: tableId, seen: 1, ...parts, rows: rowsAt('2.00') });
    expect((await cells())?.at(-1)?.[1]).toBe('2.00');
  });

  test('shows what changes, by name and not by position', () => {
    const next = {
      columns: ['Price (€)', 'Part', 'Shelf'],
      rows: [
        ['4.50', 'Brake cable', 'B3'],
        ['14.90', 'Brake lever', 'B3'],
        ['3.10', 'Bell', 'A1'],
      ],
    };
    expect(differences({ ...parts, naming: 0 }, next)).toEqual({
      changed: [{ name: 'Brake cable', column: 'Price (€)', from: '4.20', to: '4.50' }],
      added: ['Bell'],
      gone: ['Saddle'],
      newColumns: ['Shelf'],
      goneColumns: ['In stock'],
    });
  });

  test('is refused when the table changed since it was looked at, and teaches AI apps the new columns', async () => {
    const { as, tableId, agentOf } = await withTable();
    const next = { toolId: tableId, columns: ['Part', 'Shelf'], rows: [['Bell', 'A1']] };
    await expect(as('tomasz').mutation(api.tables.replace, { ...next, seen: 0 })).rejects.toThrow('changed while');
    await as('tomasz').mutation(api.tables.replace, { ...next, seen: 1 });
    const claude = await agentOf('tomasz');
    expect((await claude.call('pricelist_change_cell', newPrice)).failed).toBe(true);
    expect((await claude.call('pricelist_find_rows', { words: 'bell' })).text).toContain('A1');
  });
});
