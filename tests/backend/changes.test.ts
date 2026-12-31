import type { FunctionArgs } from 'convex/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { aboutWords } from '@/components/activity/changeWords';
import { api } from '@/convex/_generated/api';
import { switchedOff } from '@/convex/agentSettings';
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
      'Book stock in and out: always ask, now AI apps do it without asking',
      'Book stock in and out: ask the person first, now always ask',
    ]);
  });

  test('also for a rule the app tightens by itself', async () => {
    const { as, details, action } = await companyWithChanges();
    const actionId = await action('stock', 'find_part');
    await as('tomasz').mutation(api.tools.updateAction, { actionId, level: 'change' });
    expect((await details()).slice(0, 2)).toEqual([
      'See stock: AI apps do it without asking, now ask the person first',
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
      'Record what AI apps send: on, now off',
      'Name: “Warehouse stock”, now “Stock”',
      'Owner: Tomasz Brandt, now Priya Nair',
    ]);
  });
});

describe('nothing changes hands or gets looser without a trace', () => {
  test('a person who lets an app go ahead sees it, and so does the list of changes', async () => {
    const { as, details, toolId } = await companyWithChanges();
    const choose = async (choice: 'run' | 'ask' | 'never', action = 'edit_rider_email') =>
      await as('mira').mutation(api.agentSettings.set, { toolId: await toolId('rider'), action, choice });
    await choose('run', 'find_ride');
    await choose('never', 'find_ride');
    await choose('run');
    await choose('ask');
    const lines = [
      '“Change a rider’s email” in Rider accounts: AI apps did this without asking, now must ask first again',
      '“Change a rider’s email” in Rider accounts: AI apps had to ask first, now may do this without asking',
    ];
    expect((await details()).slice(0, 2)).toEqual(lines);
    expect((await as('mira').query(api.changes.aboutMe, {})).map(({ detail }) => detail).slice(0, 2)).toEqual(lines);
    expect((await details()).filter((detail) => detail.includes('Look up a ride'))).toEqual([]);
    expect(await as('lena').query(api.tools.history, { toolId: await toolId('rider') })).not.toContainEqual(
      expect.objectContaining({ actor: 'Mira Adler' }),
    );
  });

  test('how many people let apps go ahead is only counted when it names nobody', async () => {
    const { t, as, toolId, personId, action } = await companyWithChanges();
    const tickets = await toolId('tickets');
    const create = await action('tickets', 'create_ticket');
    await as('priya').mutation(api.tools.updateAction, { actionId: create, check: 'ask' });
    const keys = ['mira', 'selin', 'jonas', 'tomasz', 'noor', 'lena'];
    const everyone = new Set(await Promise.all([...keys, 'karla', 'priya', 'ines', 'omar', 'greta'].map(personId)));
    const count = async () =>
      await t.run(async (ctx) => {
        const found = await ctx.db.get('actions', create);
        return found && (await switchedOff(ctx, found, everyone));
      });
    const goAhead = { toolId: tickets, action: 'create_ticket', choice: 'run' as const };
    for (const key of keys.slice(0, 4)) await as(key).mutation(api.agentSettings.set, goAhead);
    expect(await count()).toBeNull();
    for (const key of keys.slice(4)) await as(key).mutation(api.agentSettings.set, goAhead);
    expect(await count()).toMatchObject({ count: 6, total: 11 });
  });

  test('a new owner or a new person who runs a group is written down with the old one, and told', async () => {
    const { t, as, details, stock, personId, groupId } = await companyWithChanges();
    const priya = await personId('priya');
    await as('jonas').mutation(api.tools.update, { toolId: stock, ownerId: priya });
    await as('mira').mutation(api.groups.update, {
      groupId: await groupId('Dock help'),
      name: 'Dock crew',
      managerId: priya,
    });
    expect((await details()).slice(0, 3)).toEqual([
      'Run by Mira Adler, now Priya Nair',
      'Name of a group: “Dock help”, now “Dock crew”',
      'Owner: Tomasz Brandt, now Priya Nair',
    ]);
    const mails = await t.run(async (ctx) => await ctx.db.system.query('_scheduled_functions').take(50));
    expect(mails.flatMap(({ args }) => args[0].mails ?? [])).toMatchObject([
      { to: ['tomasz@rackline.example'], subject: 'Someone else runs your tools now' },
      { to: ['priya@rackline.example'], subject: 'You run Warehouse stock now' },
      { to: ['priya@rackline.example'], subject: 'You run Dock crew now' },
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

  test('finds a handover for the one who got it and for the one who had it, once', async () => {
    const { as, details, list, stock, personId, groupId } = await companyWithChanges();
    const [mira, tomasz, priya] = await Promise.all(['mira', 'tomasz', 'priya'].map(personId));
    await as('jonas').mutation(api.tools.update, { toolId: stock, ownerId: priya });
    await as('mira').mutation(api.groups.update, { groupId: await groupId('Dock help'), managerId: priya });
    const [tool, group] = ['Owner: Tomasz Brandt, now Priya Nair', 'Run by Mira Adler, now Priya Nair'];
    expect(await details({ personId: tomasz })).toEqual([tool]);
    expect((await details({ personId: priya })).slice(0, 2)).toEqual([group, tool]);
    expect((await details({ personId: mira })).filter((detail) => detail === group)).toHaveLength(1);
    expect((await list({ personId: tomasz })).rows[0]).toMatchObject({ actor: 'Jonas Weil', person: 'Priya Nair' });
    expect((await as('tomasz').query(api.changes.aboutMe, {})).map(({ detail }) => detail)).toEqual([tool]);
  });

  test('names the group people were added to or removed from, also in this week', async () => {
    const { as, details, personId, groupId } = await companyWithChanges();
    const member = { groupId: await groupId('Dock help'), personId: await personId('paul') };
    await as('mira').mutation(api.groups.addMember, member);
    const { changed } = await as('jonas').query(api.overview.week, { now: Date.now(), since: 0 });
    expect(changed.find(({ topic }) => topic === 'groups')).toMatchObject({
      latest: 'Added Paul Ziegler to Dock help',
      group: 'Dock help',
    });
    await as('mira').mutation(api.groups.removeMember, member);
    expect((await details())[0]).toBe('Removed Paul Ziegler from Dock help');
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
