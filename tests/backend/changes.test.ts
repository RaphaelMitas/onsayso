import type { FunctionArgs } from 'convex/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { aboutWords } from '@/components/activity/changeWords';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';
import { loosens } from '@/convex/lib/changeWords';

afterEach(() => vi.unstubAllEnvs());

type Filter = Partial<FunctionArgs<typeof api.changes.list>>;

const everything = { from: 0, to: Number.MAX_SAFE_INTEGER, words: '', page: 1 };

async function companyWithChanges() {
  const company = await newCompany();
  const { as, toolId } = company;
  const list = async (filter: Filter = {}) => await as('jonas').query(api.changes.list, { ...everything, ...filter });
  const details = async (filter: Filter = {}) => (await list(filter)).rows.map(({ detail }) => detail);
  const action = async (slug: string, name: string) => {
    const found = (await as('jonas').query(api.tools.get, { slug }))?.actions.find((each) => each.name === name);
    if (!found) throw new Error(`No ${name}`);
    return found.id;
  };
  return { ...company, list, details, action, stock: await toolId('stock') };
}

describe('the history says what it was and what it is now', () => {
  test('for the rules of an action', async () => {
    const { as, details, action } = await companyWithChanges();
    const actionId = await action('stock', 'book_part');
    await as('tomasz').mutation(api.tools.updateAction, { actionId, check: 'always' });
    await as('tomasz').mutation(api.tools.updateAction, { actionId, check: 'run' });
    await as('tomasz').mutation(api.tools.updateAction, { actionId, check: 'run' });
    await as('tomasz').mutation(api.tools.updateAction, { actionId, enabled: false, title: 'Book stock' });
    expect((await details()).slice(0, 4)).toEqual([
      'Book stock: on, now off',
      'Name of an action: “Book stock in and out”, now “Book stock”',
      'Book stock in and out: always ask, now agents go ahead',
      'Book stock in and out: ask the person first, now always ask',
    ]);
  });

  test('also for a rule the app tightens by itself', async () => {
    const { as, details, action } = await companyWithChanges();
    const actionId = await action('stock', 'find_part');
    await as('tomasz').mutation(api.tools.updateAction, { actionId, level: 'change' });
    expect((await details()).slice(0, 2)).toEqual([
      'See stock: agents go ahead, now ask the person first',
      'See stock: looks things up, now changes things',
    ]);
  });

  test('for tools, settings, keys and connectors', async () => {
    const { as, details, stock, personId } = await companyWithChanges();
    await as('jonas').mutation(api.tools.update, { toolId: stock, ownerId: await personId('priya') });
    await as('priya').mutation(api.tools.update, { toolId: stock, logInputs: false, name: 'Stock' });
    await as('jonas').mutation(api.settings.update, {
      companyName: 'Rackline',
      emailDomains: ['rackline.example', 'rackline.test'],
      usageVisibility: 'admins',
    });
    await as('mira').action(api.agentKeys.create, { name: 'Cursor' });
    const { connectorId } = await as('jonas').action(api.connectors.create, { name: 'Berlin' });
    await as('jonas').mutation(api.connectors.revoke, { connectorId });
    expect((await details()).slice(0, 8)).toEqual([
      'Took back the key of the office connector Berlin',
      'Made a key for the office connector Berlin',
      'Made a personal key: Cursor',
      'Who sees usage numbers: admins and tool owners, now only admins',
      'Email domains: rackline.example, now rackline.example and rackline.test',
      'Record what agents send: on, now off',
      'Name: “Warehouse stock”, now “Stock”',
      'Owner: Tomasz Brandt, now Priya Nair',
    ]);
  });
});

describe('the page with all changes', () => {
  test('is for admins', async () => {
    const { as } = await companyWithChanges();
    await expect(as('selin').query(api.changes.list, everything)).rejects.toThrow('Only admins');
  });

  test('finds by tool, by person as the one who did it or the one it is about, by words and by time', async () => {
    const { as, details, list, stock, personId } = await companyWithChanges();
    const noor = await personId('noor');
    await as('tomasz').mutation(api.grants.set, {
      toolId: stock,
      subject: { type: 'person', id: noor },
      level: 'look',
    });
    await as('noor').action(api.agentKeys.create, { name: 'Cursor' });
    const opened = 'Opened for Noor Haddad: look things up';
    expect(await details({ toolId: stock })).toContain(opened);
    expect(await details({ toolId: stock })).not.toContain('Made a personal key: Cursor');
    expect(await details({ personId: await personId('tomasz') })).toContain(opened);
    expect(await details({ personId: noor })).toContain('Made a personal key: Cursor');
    expect(await details({ words: 'warehouse NOOR' })).toEqual([opened]);
    expect((await list({ to: 1 })).total).toBe(0);
  });

  test('names the person it is about, finds them by that name, and has a filter by kind', async () => {
    const { as, details, list, personId } = await companyWithChanges();
    const selin = await personId('selin');
    await as('jonas').mutation(api.people.update, { personId: selin, isAdmin: true });
    await as('jonas').mutation(api.groups.create, { name: 'Night shift' });
    expect((await list({ words: 'made admin selin' })).rows).toMatchObject([
      { detail: 'Made an admin', person: 'Selin Kaya', actor: 'Jonas Weil' },
    ]);
    expect(await details({ topic: 'people' })).toEqual(['Made an admin']);
    expect(await details({ topic: 'groups' })).toEqual(['Made the group Night shift']);
    const since = Date.now() - 60_000;
    const { changed } = await as('jonas').query(api.overview.week, { now: Date.now(), since });
    for (const { topic, count } of changed) expect((await list({ topic, from: since })).total).toBe(count);
  });

  test('has pages of fifty and everything at once for the download', async () => {
    const { t, list } = await companyWithChanges();
    await t.run(async (ctx) => {
      for (let index = 0; index < 120; index += 1) {
        await ctx.db.insert('events', { kind: 'settings.changed', detail: `Filler ${index}` });
      }
    });
    const filler = { words: 'filler' };
    expect(await list(filler)).toMatchObject({ total: 120, pages: 3, isCut: false });
    expect((await list({ ...filler, page: 3 })).rows).toHaveLength(20);
    expect((await list({ ...filler, page: 'all' })).rows).toHaveLength(120);
  });
});

test('a rule gets looser when agents need to ask less, or when more people get an action', () => {
  const change = { level: 'change' as const, check: 'always' as const };
  expect(loosens(change, { ...change, check: 'ask' })).toBe(true);
  expect(loosens({ ...change, check: 'people' }, change)).toBe(true);
  expect(loosens(change, { ...change, level: 'look' })).toBe(true);
  expect(loosens({ ...change, check: 'run' }, change)).toBe(false);
});

test('a change says who it is about when its own words do not', () => {
  expect(aboutWords('Made an admin', 'Selin Kaya')).toBe('Made an admin: Selin Kaya');
  expect(aboutWords('Added Selin Kaya', 'Selin Kaya')).toBe('Added Selin Kaya');
  expect(aboutWords('Took back a personal key: Cursor', 'Selin Kaya')).toBe(
    'Took back a personal key: Cursor (Selin Kaya)',
  );
  expect(aboutWords('Ended the pilot.', null)).toBe('Ended the pilot');
});
