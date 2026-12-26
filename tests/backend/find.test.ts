import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';

async function finder() {
  const company = await newCompany();
  const everything = async (key: string, text: string) => await company.as(key).query(api.find.everything, { text });
  const best = async (key: string, text: string) => (await everything(key, text)).tools.map(({ slug }) => slug)[0];
  return { ...company, everything, best };
}

describe('finding a tool in your own words', () => {
  test.each([
    ['customer', 'rider'],
    ['money back', 'billing'],
    ['I want to give a customer their money back', 'billing'],
    ['refunds', 'billing'],
    ['dock is stuck', 'dock'],
    ['spare parts', 'stock'],
    ['look up a ride', 'rider'],
  ])('“%s” leads to %s', async (text, slug) => {
    const { best } = await finder();
    expect(await best('noor', text)).toBe(slug);
  });

  test('nonsense finds nothing, and so does an empty search', async () => {
    const { everything, as } = await finder();
    for (const text of ['xylophone', ' ', '?!']) {
      const found = await everything('jonas', text);
      expect(Object.values(found).flat()).toEqual([]);
      expect(await as('jonas').query(api.find.tools, { text })).toEqual([]);
    }
  });

  test('the owner changes the words and the examples, others cannot', async () => {
    const { as, best, toolId } = await finder();
    const change = {
      toolId: await toolId('stock'),
      words: ' trombone ',
      examples: ['Find a trombone.', ' ', 'b', 'c', 'd'],
    };
    await expect(as('noor').mutation(api.find.describe, change)).rejects.toThrow('Only the owner');
    await as('tomasz').mutation(api.find.describe, change);
    expect(await best('noor', 'trombone')).toBe('stock');
    expect(await as('noor').query(api.tools.get, { slug: 'stock' })).toMatchObject({
      words: 'trombone',
      examples: ['Find a trombone.', 'b', 'c'],
    });
  });

  test('a paused tool and an action that is off are not found', async () => {
    const { as, everything, toolId } = await finder();
    const refund = (await as('selin').query(api.tools.get, { slug: 'billing' }))?.actions.find(
      ({ name }) => name === 'create_refund',
    );
    if (!refund) throw new Error('Billing has no refunds');
    expect((await everything('noor', 'issue refunds')).actions.map(({ title }) => title)).toEqual(['Issue refunds']);
    await as('selin').mutation(api.tools.updateAction, { actionId: refund.id, enabled: false });
    expect((await everything('noor', 'issue refunds')).actions).toEqual([]);
    await as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), status: 'paused' });
    expect((await everything('jonas', 'billing')).tools).toEqual([]);
  });
});

test('problems are reported in the tool for it, if it is open to the person', async () => {
  const { as, toolId } = await finder();
  const helpDesk = async () => await as('noor').query(api.find.helpDesk, {});
  expect(await helpDesk()).toEqual({ title: 'Create a ticket', tool: { slug: 'tickets', name: 'Tickets' } });
  const everyone = { toolId: await toolId('tickets'), subject: { type: 'everyone' as const } };
  await as('jonas').mutation(api.grants.set, { ...everyone, level: 'look' });
  expect(await helpDesk()).toBeNull();
});

describe('what the search shows to whom', () => {
  test('only admins find people, because only they have a page for them', async () => {
    const { everything } = await finder();
    expect((await everything('jonas', 'selin')).people.map(({ name }) => name)).toEqual(['Selin Kaya']);
    expect((await everything('mira', 'selin')).people).toEqual([]);
  });

  test('a request is found by the person who asked and by those who decide, and nobody else', async () => {
    const { everything } = await finder();
    const billing = async (key: string) => (await everything(key, 'billing')).requests;
    expect(await billing('mira')).toMatchObject([{ person: null, tool: 'Billing admin', status: 'waiting' }]);
    expect(await billing('selin')).toMatchObject([{ person: 'Mira Adler' }]);
    expect(await billing('jonas')).toMatchObject([{ person: 'Mira Adler' }]);
    expect(await billing('tomasz')).toEqual([]);
    expect((await everything('noor', 'ride 88213')).requests).toEqual([]);
  });

  test('the level is the one of the person who searches', async () => {
    const { everything } = await finder();
    const levels = async (key: string) =>
      (await everything(key, 'billing')).tools.map(({ level, runs }) => [level, runs]);
    expect(await levels('noor')).toEqual([[null, false]]);
    expect(await levels('selin')).toEqual([['change', true]]);
  });
});

test('the page about connecting shows an AI app from its first call on, to its person only', async () => {
  const { as, agentOf } = await newCompanyWithAgents();
  const apps = async (key: string) => (await as(key).query(api.connection.get, {})).apps;
  const { keyId } = await as('karla').action(api.agentKeys.create, { name: 'Cursor' });
  expect(await apps('karla')).toMatchObject([{ name: 'Cursor', keyId, lastUsedAt: null }]);
  await agentOf('karla', 'Claude');
  expect((await apps('karla')).find(({ name }) => name === 'Claude')?.lastUsedAt).toBeGreaterThan(0);
  expect(await apps('noor')).toEqual([]);
});
