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
  const makeAdmin = async (who: string) =>
    await as('jonas').mutation(api.people.update, { personId: await personId(who), isAdmin: true });
  const mails = async () =>
    await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).flatMap(({ name, args: [args] }) =>
        name.includes('deliver') ? args.mails : [],
      ),
    );
  return { ...company, key, connectorId, add, turnOn, shelf, makeAdmin, mails };
}

async function takenOver() {
  const office = await sharedStock();
  const { as, t, connectorId } = office;
  await office.makeAdmin('priya');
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
    const { t, as, command, agentOf, personId, toolId, turnOn, arrive } = await takenOver();
    const { call } = await agentOf('omar');
    expect((await call('shelf_see_stock', { number: '200' })).failed).toBe(true);
    expect(await t.query(api.jobs.waiting, { key: command })).toEqual([]);
    await arrive();
    await as('jonas').mutation(api.tools.update, { toolId: await toolId('shelf'), ownerId: await personId('jonas') });
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    await turnOn('priya');
  });

  test('removing the connector and adding the tool through another one is the same thing', async () => {
    const { t, as, connectorId, makeAdmin, add, turnOn, shelf, mails } = await sharedStock();
    await makeAdmin('priya');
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
    const { t, as, connectorId, personId, toolId, turnOn } = await sharedStock();
    const renew = async () => {
      const { key } = await as('jonas').action(api.connectors.renew, { connectorId });
      await t.mutation(api.connectors.announce, { key, offers: [stock] });
    };
    await renew();
    await expect(turnOn('jonas')).rejects.toThrow('You made the new command');
    await turnOn('omar');
    await as('jonas').mutation(api.tools.update, { toolId: await toolId('shelf'), ownerId: await personId('jonas') });
    await renew();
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

  test('a tool that only looks things up says so, also to someone who may change things', async () => {
    const { shelf } = await sharedStock();
    expect(await shelf()).toMatchObject({ level: 'change', usableLevel: 'look' });
  });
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
