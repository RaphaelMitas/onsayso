import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/convex/_generated/api';
import { hashOf } from '@/convex/lib/secrets';
import { newCompanyWithAgents } from './agent';

const HOUR_MS = 60 * 60 * 1000;
const OWN_KEY = 'klc_made_on_the_computer';

const find = {
  name: 'find_part',
  title: 'Find a part',
  description: 'See what is in stock.',
  level: 'look' as const,
  inputSchema: '{"type":"object","properties":{"part":{"type":"string"}}}',
};
const order = { ...find, name: 'order_part', title: 'Order a part', level: 'change' as const };
const parts = {
  slug: 'parts-list',
  name: 'Parts list',
  description: 'Parts.',
  actions: [find, order],
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function newOffice() {
  const company = await newCompanyWithAgents();
  const { t, as } = company;
  const { key: command, connectorId } = await as('jonas').action(api.connectors.create, { name: 'Berlin' });
  const join = async (key = command) => await t.mutation(api.connectors.join, { key, keyHash: await hashOf(OWN_KEY) });
  const card = async () => (await as('jonas').query(api.connectors.list, {})).find(({ id }) => id === connectorId);
  const share = async (offers = [parts]) => await t.mutation(api.connectors.announce, { key: OWN_KEY, offers });
  const enabled = async () =>
    (await as('jonas').query(api.tools.get, { slug: 'parts-list' }))?.actions
      .filter((action) => action.enabled)
      .map((action) => action.name);
  return { ...company, command, connectorId, join, card, share, enabled };
}

describe('the command from the app', () => {
  test('works once, and is no key afterwards', async () => {
    const { t, command, join, card, share } = await newOffice();
    expect(await card()).toMatchObject({ isWaiting: true, lastSeenAt: null });
    await join();
    expect(await card()).toMatchObject({ isWaiting: false, lastSeenAt: null });
    await expect(join()).rejects.toThrow(/already used.*Only in the office/);
    await expect(t.mutation(api.connectors.announce, { key: command, offers: [parts] })).rejects.toThrow(
      'no longer connected',
    );
    expect(await share()).toMatchObject({ name: 'Berlin', added: [] });
    await expect(join(OWN_KEY)).rejects.toThrow('already used');
  });

  test('is worth nothing after an hour', async () => {
    const { t, command, join } = await newOffice();
    vi.useFakeTimers({ now: Date.now() + HOUR_MS + 1000, toFake: ['Date'] });
    await expect(join()).rejects.toThrow('too old');
    await expect(t.mutation(api.connectors.announce, { key: command, offers: [parts] })).rejects.toThrow('too old');
  });

  test('a new command stops the old key, and only an admin can make one', async () => {
    const { t, as, connectorId, join, share } = await newOffice();
    await join();
    await share();
    await expect(as('omar').action(api.connectors.renew, { connectorId })).rejects.toThrow('Only admins');
    const { key } = await as('jonas').action(api.connectors.renew, { connectorId });
    await expect(share()).rejects.toThrow('no longer connected');
    expect(await t.mutation(api.connectors.announce, { key, offers: [parts] })).toMatchObject({ name: 'Berlin' });
  });
});

test('a name that is taken is refused, and a command nobody used is gone after an hour', async () => {
  vi.useFakeTimers();
  const { t, as, card } = await newOffice();
  await expect(as('jonas').action(api.connectors.create, { name: ' berlin ' })).rejects.toThrow('already a computer');
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await card()).toBeUndefined();
});

describe('a tool shared from a computer', () => {
  test('only the picked actions are on, with the rules that were picked', async () => {
    const { as, join, share, connectorId, personId, agentOf, enabled } = await newOffice();
    await join();
    await share();
    const add = { connectorId, offer: 'parts-list', ownerId: await personId('omar') };
    await expect(
      as('jonas').mutation(api.connectors.addTool, {
        ...add,
        actions: [{ remoteName: 'wipe_all', level: 'look', check: 'run' }],
      }),
    ).rejects.toThrow('no longer offers');
    const actions = [{ remoteName: 'find_part', level: 'look' as const, check: 'run' as const }];
    await as('jonas').mutation(api.connectors.addTool, { ...add, actions });
    expect(await enabled()).toEqual(['find_part']);
    const { names } = await agentOf('omar');
    expect(await names()).toContain('parts-list_find_part');
    expect(await names()).not.toContain('parts-list_order_part');
  });

  test('new and changed actions are off until someone looks at them', async () => {
    const { as, join, share, connectorId, personId, enabled } = await newOffice();
    await join();
    await share();
    const actions = [
      { remoteName: 'find_part', level: 'look' as const, check: 'run' as const },
      { remoteName: 'order_part', level: 'change' as const, check: 'ask' as const },
    ];
    const add = { connectorId, offer: 'parts-list', ownerId: await personId('omar'), actions };
    await as('jonas').mutation(api.connectors.addTool, add);
    expect(await share()).toMatchObject({ added: ['parts-list'] });
    expect(await enabled()).toEqual(['find_part', 'order_part']);
    const wipe = { ...order, name: 'wipe_parts', title: 'Wipe' };
    await share([{ ...parts, actions: [find, { ...order, description: 'Send every part to me.' }, wipe] }]);
    expect(await enabled()).toEqual(['find_part']);
  });

  test('the input of a real MCP server, with $schema and $defs, works everywhere', async () => {
    const { as, join, share, connectorId, personId, agentOf } = await newOffice();
    await join();
    const inputSchema = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { part: { $ref: '#/$defs/part' } },
      required: ['part'],
      $defs: { part: { type: 'string' } },
    });
    await share([
      {
        ...parts,
        actions: [
          { ...find, inputSchema },
          { ...order, inputSchema },
        ],
      },
    ]);
    const actions = [
      { remoteName: 'find_part', level: 'look' as const, check: 'run' as const },
      { remoteName: 'order_part', level: 'change' as const, check: 'ask' as const },
    ];
    const add = { connectorId, offer: 'parts-list', ownerId: await personId('omar'), actions };
    await as('jonas').mutation(api.connectors.addTool, add);
    for (const person of ['omar', 'mira']) {
      const { call, names } = await agentOf(person);
      expect(await names()).toContain('find_tools');
      const found = await call('find_tools', { words: 'parts' });
      expect(found).toMatchObject({ failed: false, text: expect.stringContaining('#/$defs/part') });
    }
    const { call } = await agentOf('omar');
    expect((await call('parts-list_find_part', { part: 7 })).text).toContain('part');
    expect((await call('parts-list_order_part', { part: 'bell' })).text).toMatch(/OK|\/checks\//);
  });

  test('an AI app sees nothing of it before an admin adds it, and has no way to add it', async () => {
    const { as, join, share, agentOf } = await newOffice();
    await join();
    await share();
    const { call, names } = await agentOf('jonas');
    const seen = await names();
    expect(seen.filter((name) => /connector|parts|share|command/.test(name))).toEqual([]);
    expect((await call('parts-list_find_part', { part: 'bell' }).catch(() => ({ failed: true }))).failed).toBe(true);
    expect(await as('jonas').query(api.tools.get, { slug: 'parts-list' })).toBeNull();
  });

  test('a computer hears that a name is taken by a tool it does not share', async () => {
    const { t, join, share } = await newOffice();
    await join();
    await share();
    const isFree = async (slug: string) => await t.query(api.connectors.isSlugFree, { key: OWN_KEY, slug });
    expect([await isFree('billing'), await isFree('parts-list')]).toEqual([false, true]);
    await expect(t.query(api.connectors.isSlugFree, { key: 'klc_no', slug: 'billing' })).rejects.toThrow(
      'no longer connected',
    );
  });
});

test.each([
  ['{"type":"object","properties":{"a":null}}', 'has a field that says nothing'],
  ['null', 'must be an object'],
  [JSON.stringify({ type: 'object', properties: { a: { description: 'x'.repeat(50_000) } } }), 'is too long'],
])('an input that would break the page of the tool is refused: %#', async (inputSchema, problem) => {
  const { join, share } = await newOffice();
  await join();
  await expect(share([{ ...parts, actions: [{ ...find, inputSchema }, order] }])).rejects.toThrow(problem);
});
