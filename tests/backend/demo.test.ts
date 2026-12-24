import { describe, expect, test } from 'vitest';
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
  await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount: '14.20' });
  const { id } = await waitingCheck('selin');
  await as('selin').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
  await runScheduled();
  expect((await call('wait_for', { id })).text).toContain('Ride 88213 was already refunded in full.');
});
