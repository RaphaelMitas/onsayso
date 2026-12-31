import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { hashOf } from '@/convex/lib/secrets';
import { newCompanyWithAgents } from './agent';

const look = {
  name: 'see_stock',
  title: 'See stock',
  description: 'See stock.',
  level: 'look' as const,
  inputSchema: '{"type":"object","properties":{"number":{"type":"string","examples":["200"]}},"required":["number"]}',
};
const stock = { slug: 'shelf', name: 'Shelf', description: 'Stock.', actions: [look] };
const HOUR = 60 * 60_000;
const later = (hours: number) => vi.useFakeTimers({ now: Date.now() + hours * HOUR, toFake: ['Date'] });
const actions = [{ remoteName: 'see_stock', level: 'look' as const, check: 'run' as const }];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function sharedStock() {
  const company = await newCompanyWithAgents();
  const { t, as, personId, toolId } = company;
  vi.stubEnv('DEMO_JWKS', undefined);
  const { key, connectorId } = await as('jonas').action(api.connectors.create, { name: 'Berlin' });
  await t.mutation(api.connectors.announce, { key, offers: [stock] });
  const add = async (connector = connectorId, owner = 'omar') =>
    await as('jonas').mutation(api.connectors.addTool, {
      connectorId: connector,
      offer: 'shelf',
      ownerId: await personId(owner),
      actions,
    });
  await add();
  const turnOn = async (who: string) =>
    await as(who).mutation(api.tools.update, { toolId: await toolId('shelf'), status: 'active' });
  const shelf = async (who = 'omar') => await as(who).query(api.tools.get, { slug: 'shelf' });
  const setAdmin = async (who: string, isAdmin: boolean) =>
    await as('jonas').mutation(api.people.update, { personId: await personId(who), isAdmin });
  const giveTo = async (who: string) =>
    await as('jonas').mutation(api.tools.update, { toolId: await toolId('shelf'), ownerId: await personId(who) });
  const mails = async () =>
    await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).flatMap(({ name, args: [args] }) =>
        name.includes('deliver') ? args.mails : [],
      ),
    );
  return { ...company, key, connectorId, add, turnOn, shelf, setAdmin, giveTo, mails };
}

async function takenOver() {
  const office = await sharedStock();
  const { as, t, connectorId } = office;
  await office.setAdmin('priya', true);
  later(25);
  const { key: command } = await as('jonas').action(api.connectors.renew, { connectorId });
  const arrive = async () => {
    const stolen = 'klc_made_by_the_thief';
    await t.mutation(api.connectors.join, { key: command, keyHash: await hashOf(stolen) });
    await t.mutation(api.connectors.announce, { key: stolen, offers: [stock] });
    return stolen;
  };
  return { ...office, command, arrive };
}

describe('after a new command', () => {
  test('the tools are off, whoever made it cannot turn them on, and owner and admins are told', async () => {
    const { agentOf, arrive, turnOn, shelf, mails } = await takenOver();
    const { call, names } = await agentOf('omar');
    expect((await shelf())?.status).toBe('paused');
    await expect(turnOn('omar')).rejects.toThrow('does not share Shelf yet');
    expect(await mails()).not.toContainEqual(
      expect.objectContaining({ subject: expect.stringMatching(/^Berlin may/) }),
    );
    await arrive();
    expect((await shelf())?.status).toBe('paused');
    expect((await call('shelf_see_stock', { number: '200' })).failed).toBe(true);
    expect(await names()).not.toContain('shelf_see_stock');
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    const [mail] = (await mails()).filter(({ subject }: { subject: string }) => subject.startsWith('Berlin may'));
    expect(mail.to.toSorted()).toEqual(['jonas', 'omar', 'priya'].map((name) => `${name}@rackline.example`));
    await turnOn('omar');
    expect(await shelf()).toMatchObject({ status: 'active', newComputer: null });
  });

  test('becoming the owner, or using the command without joining, does not get around it', async () => {
    const { t, command, agentOf, giveTo, turnOn, arrive } = await takenOver();
    const { call } = await agentOf('omar');
    expect((await call('shelf_see_stock', { number: '200' })).failed).toBe(true);
    expect(await t.query(api.jobs.waiting, { key: command })).toEqual([]);
    await arrive();
    await giveTo('jonas');
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    await turnOn('priya');
  });

  test('taking away the other admin and becoming the owner first gives no way in for a day, and is not silent', async () => {
    const { t, as, connectorId, setAdmin, giveTo, turnOn, shelf, mails } = await sharedStock();
    await setAdmin('priya', true);
    later(25);
    await setAdmin('priya', false);
    await giveTo('jonas');
    const { key } = await as('jonas').action(api.connectors.renew, { connectorId });
    await t.mutation(api.connectors.announce, { key, offers: [stock] });
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    const card = (await shelf('jonas'))?.newComputer;
    expect(card?.whyNot).toContain('You made the new command');
    const told = async (words: string) =>
      (await mails()).filter(({ subject }) => subject.includes(words)).flatMap(({ to }) => to);
    expect(await told('Priya Nair is no longer an admin')).toEqual(['priya@rackline.example']);
    expect(await told('Someone else runs your tools now')).toEqual(['omar@rackline.example']);
    expect((await told('Berlin may run on another computer')).toSorted()).toEqual(
      ['jonas', 'omar', 'priya'].map((name) => `${name}@rackline.example`),
    );
    later(25);
    await turnOn('jonas');
  });

  test('neither a new admin nor a new owner can turn it on for a day, whoever chose them', async () => {
    const { arrive, setAdmin, giveTo, turnOn } = await takenOver();
    await arrive();
    await setAdmin('paul', true);
    await giveTo('noor');
    for (const accomplice of ['paul', 'noor']) {
      await expect(turnOn(accomplice)).rejects.toThrow('less than a day old');
    }
    later(23);
    await expect(turnOn('noor')).rejects.toThrow('less than a day old');
    later(2);
    await turnOn('noor');
  });

  test('pausing the owner and the other admin does not get around it either', async () => {
    const { as, arrive, personId, toolId, turnOn } = await takenOver();
    await arrive();
    const handover = { tools: [{ id: await toolId('shelf'), next: await personId('jonas') }], groups: [] };
    await as('jonas').mutation(api.people.pause, { personId: await personId('omar'), handover });
    const none = { tools: [], groups: [] };
    await as('jonas').mutation(api.people.pause, { personId: await personId('priya'), handover: none });
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
  });

  test('removing the connector and adding the tool through another one is the same thing', async () => {
    const { t, as, connectorId, setAdmin, add, turnOn, shelf, mails } = await sharedStock();
    await setAdmin('priya', true);
    await as('jonas').mutation(api.connectors.revoke, { connectorId });
    const next = await as('jonas').action(api.connectors.create, { name: 'Other' });
    await t.mutation(api.connectors.announce, { key: next.key, offers: [stock] });
    await add(next.connectorId);
    expect((await shelf())?.status).toBe('paused');
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    expect(await mails()).toContainEqual(expect.objectContaining({ subject: expect.stringMatching(/^Other may/) }));
    await turnOn('omar');
  });

  test('the only admin can go on alone only with tools they own', async () => {
    const { t, as, connectorId, giveTo, turnOn } = await sharedStock();
    const renew = async () => {
      const { key } = await as('jonas').action(api.connectors.renew, { connectorId });
      await t.mutation(api.connectors.announce, { key, offers: [stock] });
    };
    await renew();
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    await turnOn('omar');
    await giveTo('jonas');
    await renew();
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    later(25);
    await turnOn('jonas');
  });
});

describe('trying a tool in the browser', () => {
  test('runs as the person, with the example, and is recorded like any other use', async () => {
    const { t, as, key, actionId, shelf, lastCalls } = await sharedStock();
    const [action] = (await shelf())?.actions ?? [];
    expect(action.fields).toMatchObject([{ name: 'number', example: '200', isRequired: true }]);
    const answer = as('omar').action(api.calls.look, {
      actionId: await actionId('shelf', 'see_stock'),
      input: '{"number":"200"}',
    });
    const jobId = await vi.waitFor(async () => {
      const [first] = await t.query(api.jobs.waiting, { key });
      if (!first) throw new Error('Nothing waits yet');
      return first;
    });
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toMatchObject({ person: 'omar@rackline.example' });
    await t.mutation(api.jobs.report, { key, jobId, outcome: { ok: true, text: '12 left' } });
    expect(await answer).toEqual({ ok: true, text: '12 left' });
    expect(await lastCalls()).toMatchObject([{ door: 'browser', agent: 'Browser', status: 'done' }]);
  });

  test('is only for people who have the tool, for looking up, and for fitting input', async () => {
    const { as, actionId } = await sharedStock();
    const see = await actionId('shelf', 'see_stock');
    const tried = async (who: string, id = see, input = '{"number":"200"}') =>
      await as(who).action(api.calls.look, { actionId: id, input });
    await expect(tried('mira')).rejects.toThrow('locked for Mira Adler');
    await expect(tried('omar', see, '{}')).rejects.toThrow('Missing: number');
    await expect(tried('selin', await actionId('billing', 'create_refund'))).rejects.toThrow('look something up');
  });

  test('does not count as a connected AI app', async () => {
    const { t, as, key, actionId, agentOf } = await sharedStock();
    const answer = as('omar').action(api.calls.look, {
      actionId: await actionId('shelf', 'see_stock'),
      input: '{"number":"200"}',
    });
    const [jobId] = await vi.waitFor(async () => {
      const jobs = await t.query(api.jobs.waiting, { key });
      return jobs.length > 0 ? jobs : Promise.reject(new Error('Nothing waits yet'));
    });
    await t.mutation(api.jobs.claim, { key, jobId });
    await t.mutation(api.jobs.report, { key, jobId, outcome: { ok: true, text: '12 left' } });
    await answer;
    expect((await as('omar').query(api.people.me, {}))?.hasAgent).toBe(false);
    await (await agentOf('omar')).names();
    expect((await as('omar').query(api.people.me, {}))?.hasAgent).toBe(true);
  });
});

describe('removing an office tool', () => {
  test('closes it for everyone, answers who waits, and keeps the record', async () => {
    const { t, as, toolId, agentOf, shelf, mails } = await sharedStock();
    const id = await toolId('shelf');
    await as('mira').mutation(api.requests.make, { toolId: id, level: 'look', reason: 'To answer riders.' });
    await expect(as('mira').mutation(api.tools.remove, { toolId: id })).rejects.toThrow('Only the owner');
    await as('omar').mutation(api.tools.remove, { toolId: id });
    expect([await shelf(), await shelf('jonas')]).toEqual([null, null]);
    expect((await as('jonas').query(api.tools.home, {})).map(({ slug }) => slug)).not.toContain('shelf');
    expect(await (await agentOf('omar')).names()).not.toContain('shelf_see_stock');
    await expect(as('omar').mutation(api.tools.update, { toolId: id, status: 'active' })).rejects.toThrow('no longer');
    const kept = await t.run(async (ctx) => ({
      grants: await ctx.db
        .query('grants')
        .withIndex('by_tool', (q) => q.eq('toolId', id))
        .collect(),
      history: await ctx.db
        .query('events')
        .withIndex('by_tool', (q) => q.eq('toolId', id))
        .collect(),
      request: await ctx.db
        .query('requests')
        .withIndex('by_tool', (q) => q.eq('toolId', id))
        .first(),
    }));
    expect(kept.grants).toEqual([]);
    expect(kept.history.length).toBeGreaterThan(1);
    expect(kept.request).toMatchObject({ status: 'declined', note: 'This tool was removed.' });
    expect(await mails()).toContainEqual(expect.objectContaining({ subject: 'Omar Nasser removed Shelf' }));
  });

  test('adding it again starts from zero, and is no way around the rule for a new computer', async () => {
    const { t, as, key, connectorId, toolId, add, turnOn, shelf, setAdmin } = await sharedStock();
    await setAdmin('priya', true);
    later(25);
    await as('jonas').mutation(api.tools.remove, { toolId: await toolId('shelf') });
    expect((await t.mutation(api.connectors.announce, { key, offers: [stock] })).added).toEqual([]);
    const renewed = await as('jonas').action(api.connectors.renew, { connectorId });
    await t.mutation(api.connectors.announce, { key: renewed.key, offers: [stock] });
    await add();
    expect((await shelf())?.status).toBe('paused');
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    await turnOn('omar');
  });

  test('a yes for once ends with the tool, and a limit does not come back with it', async () => {
    const { t, as, key, connectorId, personId, toolId, agentOf, decide, levelOf } = await sharedStock();
    const order = {
      name: 'order_stock',
      title: 'Order stock',
      description: 'Order stock.',
      level: 'change' as const,
      inputSchema: '{"type":"object","properties":{"amount":{"type":"string"}},"required":["amount"]}',
    };
    await t.mutation(api.connectors.announce, { key, offers: [stock, { ...stock, slug: 'orders', actions: [order] }] });
    const add = async () =>
      await as('jonas').mutation(api.connectors.addTool, {
        connectorId,
        offer: 'orders',
        ownerId: await personId('omar'),
        actions: [{ remoteName: 'order_stock', level: 'change', check: 'run' }],
      });
    await add();
    expect([await levelOf('omar', 'orders'), await levelOf('omar', 'shelf')]).toEqual(['change', 'look']);
    const id = await toolId('orders');
    const saved = async () => (await as('omar').query(api.tools.get, { slug: 'orders' }))?.actions[0];
    const actionId = (await saved())?.id;
    if (!actionId) throw new Error('No action');
    const limit = { field: 'amount', amount: 50, perDay: 5, total: 250 };
    await as('omar').mutation(api.tools.updateAction, { actionId, check: 'limit', limit });
    const { call } = await agentOf('mira');
    const input = { amount: '7' };
    const wish = { tool: 'orders', level: 'change', reason: 'Seven are missing.', action: 'orders_order_stock', input };
    await call('request_access', wish);
    const [request] = (await as('omar').query(api.requests.inbox, {})).yours;
    await decide('omar', request.id, { type: 'once' });
    const unused = async () =>
      (await t.run(async (ctx) => await ctx.db.query('passes').collect())).filter((pass) => pass.toolId === id);
    expect(await unused()).toHaveLength(1);
    await as('omar').mutation(api.tools.remove, { toolId: id });
    expect(await unused()).toEqual([]);
    await add();
    await as('omar').mutation(api.tools.update, { toolId: id, status: 'active' });
    expect((await call('orders_order_stock', input)).text).toContain('is locked for Mira Adler');
    expect(await saved()).toMatchObject({ check: 'run', limit: null, limitWords: null });
  });

  test('is only for office tools', async () => {
    const { as, toolId } = await sharedStock();
    const remove = as('selin').mutation(api.tools.remove, { toolId: await toolId('billing') });
    await expect(remove).rejects.toThrow('Only office tools');
  });
});

test('a connector that stops says so right away, and is back with its next heartbeat', async () => {
  const { t, as, key, shelf } = await sharedStock();
  await t.mutation(api.connectors.goodbye, { key });
  expect((await shelf())?.isOffline).toBe(true);
  const [{ lastSeenAt }] = await as('jonas').query(api.connectors.list, {});
  expect(Date.now() - (lastSeenAt ?? 0)).toBeGreaterThan(90_000);
  await t.mutation(api.connectors.heartbeat, { key });
  expect((await shelf())?.isOffline).toBe(false);
  await expect(t.mutation(api.connectors.goodbye, { key: 'klc_no' })).rejects.toThrow('no longer connected');
});

test('people see that a tool is offline, until its connector is back', async () => {
  const { t, as, key, connectorId, shelf } = await sharedStock();
  await t.mutation(internal.connectors.noticeOffline, {});
  expect((await shelf())?.isOffline).toBe(false);
  vi.useFakeTimers({ now: Date.now() + 5 * 60_000, toFake: ['Date'] });
  await t.mutation(internal.connectors.noticeOffline, {});
  expect((await shelf())?.isOffline).toBe(true);
  await t.mutation(api.connectors.heartbeat, { key });
  expect((await shelf())?.isOffline).toBe(false);
  await as('jonas').mutation(api.connectors.revoke, { connectorId });
  expect((await shelf())?.isOffline).toBe(true);
});
