import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';

describe('starting the demo over', () => {
  test('keeps the demo office and its tool, also when that tool was paused, and nothing else', async () => {
    const { t, as, toolId } = await newCompanyWithAgents();
    await t.mutation(internal.demo.wireOffice, { connectorKeyHash: 'first', dockKeyHash: 'old' });
    await t.mutation(internal.demo.wireOffice, { connectorKeyHash: 'second', dockKeyHash: 'dock' });
    const [office] = await as('jonas').query(api.connectors.list, {});
    await as('jonas').action(api.connectors.create, { name: 'Someone else' });
    await as('tomasz').mutation(api.tools.update, { toolId: await toolId('dock'), status: 'paused' });
    await as('jonas').mutation(api.demo.startOver, { confirm: true });
    expect((await as('jonas').query(api.connectors.list, {})).map(({ id }) => id)).toEqual([office.id]);
    const dock = await toolId('dock');
    expect((await t.run(async (ctx) => await ctx.db.get('tools', dock)))?.keyHash).toBe('dock');
    await expect(as('jonas').mutation(api.connectors.revoke, { connectorId: office.id })).rejects.toThrow(
      'The demo needs this connector',
    );
    await expect(as('tomasz').action(api.tickets.createToolKey, { toolId: dock })).rejects.toThrow('The demo needs');
    expect((await t.run(async (ctx) => await ctx.db.get('tools', dock)))?.keyHash).toBe('dock');
  });

  test('someone who is paused can start over, and shows as paused before', async () => {
    const { as, personId } = await newCompanyWithAgents();
    await as('jonas').mutation(api.people.update, { personId: await personId('mira'), status: 'suspended' });
    const paused = async () =>
      (await as('mira').query(api.demo.personas, {})).filter((each) => each.paused).map(({ key }) => key);
    expect(await paused()).toEqual(['mira']);
    await as('mira').mutation(api.demo.startOver, { confirm: true });
    expect(await paused()).toEqual([]);
  });
});

test('the scripted agent can run again after it finished', async () => {
  const { as, runScheduled, waitingCheck, lastCalls, agentOf } = await newCompanyWithAgents();
  const runOnce = async () => {
    await as('selin').action(api.demoAgent.say, {});
    await as('selin').mutation(api.checks.decide, {
      checkId: (await waitingCheck('selin')).id,
      go: true,
      remember: false,
    });
    await runScheduled();
    return (await lastCalls())[0].status;
  };
  expect(await runOnce()).toBe('done');
  expect(await runOnce()).toBe('done');
  const { call } = await agentOf('selin');
  const again = await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount: '14.20' });
  expect(again).toMatchObject({ failed: true });
  expect(again.text).toContain('Ride 88213 was already refunded by Selin Kaya just now');
  expect(await waitingCheck('selin')).toBeUndefined();
});

describe('the scripted agent while it waits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function waitingAgent() {
    const company = await newCompanyWithAgents();
    const { t, as, decide, personId, waitingRequest } = company;
    const say = async () => await as('mira').action(api.demoAgent.say, {});
    const scene = async () => await as('mira').query(api.demoAgent.scene, {});
    const pass = async (ms: number) => await vi.advanceTimersByTimeAsync(ms);
    const open = async (level: 'look' | 'change' = 'change') =>
      await decide('selin', await waitingRequest(), {
        type: 'open',
        subject: { type: 'person', id: await personId('mira') },
        level,
      });
    const checks = async () => await t.run(async (ctx) => await ctx.db.query('checks').take(10));
    const requests = async () => await t.run(async (ctx) => await ctx.db.query('requests').take(10));
    return { ...company, say, scene, pass, open, checks, requests };
  }

  test('carries on by itself after the yes, once, however often it was told to', async () => {
    const { as, say, scene, pass, open, checks, waitingCheck, lastCalls } = await waitingAgent();
    expect((await scene())?.request).toMatchObject({ status: 'waiting', agent: 'Claude' });
    await say();
    await pass(3000);
    await say();
    await pass(3000);
    expect(await checks()).toHaveLength(0);
    await open();
    await pass(1500);
    expect(await checks()).toHaveLength(1);
    const { id, confirmLabel } = await waitingCheck('mira');
    expect(confirmLabel).toBe('Refund €14.20 to Jule Peters');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await pass(5000);
    expect(await checks()).toHaveLength(1);
    expect((await scene())?.check).toMatchObject({ status: 'done' });
    expect((await lastCalls())[0]).toMatchObject({ agent: 'Demo assistant', status: 'done' });
  });

  test('stops when the owner opens less, and does not ask again by itself', async () => {
    const { say, pass, open, checks, requests } = await waitingAgent();
    await say();
    await open('look');
    await pass(5000);
    expect(await checks()).toHaveLength(0);
    expect(await requests()).toHaveLength(1);
  });

  test.each(['open', 'once'] as const)('goes on however late the yes comes: %s', async (type) => {
    const { say, scene, pass, open, checks, decide, waitingRequest } = await waitingAgent();
    await say();
    await pass(60 * 60_000);
    if (type === 'open') await open();
    else await decide('selin', await waitingRequest(), { type: 'once' });
    expect((await scene())?.isAllowed).toBe(true);
    await pass(1000);
    expect(await checks()).toHaveLength(1);
    expect((await scene())?.check).toMatchObject({ status: 'waiting' });
  });

  test('starting over ends it', async () => {
    const { as, say, pass, checks, scene, toolId, personId } = await waitingAgent();
    await say();
    await pass(2000);
    await as('jonas').mutation(api.demo.startOver, { confirm: true });
    await as('selin').mutation(api.grants.set, {
      toolId: await toolId('billing'),
      subject: { type: 'person', id: await personId('mira') },
      level: 'change',
    });
    await pass(5000);
    expect(await checks()).toHaveLength(0);
    expect(await scene()).toMatchObject({ hasStarted: false, isOpen: true });
  });

  test('finishes the refund when nobody has to be asked first', async () => {
    const { as, say, pass, open, actionId, lastCalls } = await waitingAgent();
    const refund = await actionId('billing', 'create_refund');
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'run' });
    await say();
    await open();
    await pass(2000);
    expect((await lastCalls())[0]).toMatchObject({ agent: 'Demo assistant', status: 'done' });
  });
});
