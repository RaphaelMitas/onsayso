import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';

const firstPage = { numItems: 20, cursor: null };

describe('named record', () => {
  test('an admin needs a reason, and the person sees it', async () => {
    const { as, personId } = await newCompany();
    const mira = await personId('mira');
    await expect(as('selin').mutation(api.activity.openRecord, { personId: mira, reason: 'Curious' })).rejects.toThrow(
      'Only admins',
    );
    await expect(as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: '' })).rejects.toThrow(
      'Say why',
    );
    const viewId = await as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: 'Wrong refund' });
    const record = await as('jonas').query(api.activity.record, { viewId, paginationOpts: firstPage });
    expect(record.page).toHaveLength(3);
    const [seen] = await as('mira').query(api.activity.viewsOfMe, {});
    expect(seen).toMatchObject({ viewer: 'Jonas Weil', reason: 'Wrong refund' });
  });

  test('a view belongs to the admin who opened it', async () => {
    const { as, personId } = await newCompany();
    const viewId = await as('jonas').mutation(api.activity.openRecord, {
      personId: await personId('mira'),
      reason: 'Wrong refund',
    });
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    expect(await as('priya').query(api.activity.view, { viewId })).toBeNull();
  });
});

describe('usage', () => {
  const month = new Date().toISOString().slice(0, 7);

  test('who sees numbers follows the setting', async () => {
    const { as } = await newCompany();
    const seen = async (key: string) =>
      (await as(key).query(api.usage.month, { month })).tools.map((tool) => tool.slug).sort();
    expect(await seen('selin')).toEqual(['billing']);
    expect(await seen('mira')).toEqual([]);
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'admins' });
    expect(await seen('selin')).toEqual([]);
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'everyone' });
    expect(await seen('mira')).toHaveLength(5);
  });

  test('tools with fewer than five people show no numbers', async () => {
    const { as } = await newCompany();
    const { tools } = await as('jonas').query(api.usage.month, { month });
    expect(tools.find((tool) => tool.slug === 'dock')).toMatchObject({ hidden: true, uses: null, through: [] });
    expect(tools.find((tool) => tool.slug === 'billing')).toMatchObject({ hidden: false, uses: 486 });
  });
});

describe('what a person sees about themselves', () => {
  const page = { paginationOpts: firstPage };

  test('a confirmed change says exactly what was done and when it was confirmed', async () => {
    const { as, agentOf, waitingCheck, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('selin');
    await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount: '14.20' });
    const latest = async () => (await as('selin').query(api.activity.mine, page)).page[0];
    expect(await latest()).toMatchObject({ label: 'Refund €14.20 to Jule Peters', confirmedAt: null });
    const { id } = await waitingCheck('selin');
    await as('selin').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await runScheduled();
    expect(await latest()).toMatchObject({ status: 'done', confirmedAt: expect.any(Number) });
    await call('billing_find_payment', { ride: '88213' });
    expect(await latest()).toMatchObject({ label: null, confirmedAt: null });
  });

  test('the label hides secrets, stays away with the inputs, and is never half filled', async () => {
    const { as, toolId, agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('selin');
    const latest = async () => (await as('selin').query(api.activity.mine, page)).page[0].label;
    await call('billing_create_refund', { ride: '88213', rider: '4111 1111 1111 1111', amount: '14.20' });
    expect(await latest()).toBe('Refund €14.20 to hidden');
    await as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), logInputs: false });
    await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount: '14.20' });
    expect(await latest()).toBeNull();
    const mira = await agentOf('mira');
    await as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), logInputs: true });
    await mira.call('billing_create_refund', { ride: '88213' });
    const [refused] = (await as('mira').query(api.activity.mine, page)).page;
    expect(refused).toMatchObject({ status: 'refused', label: null, inputs: '{"ride":"88213"}' });
  });

  test('answers to requests show who decided, newest first, and only the own ones', async () => {
    const { as, personId, waitingRequest } = await newCompany();
    const decline = { type: 'decline' as const, note: 'Send refunds to me.' };
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      seen: { level: 'change', version: 0 },
      decision: decline,
    });
    expect(await as('mira').query(api.activity.opened, {})).toMatchObject([
      { kind: 'declined', by: 'Selin Kaya', slug: 'billing', level: 'change', note: 'Send refunds to me.' },
    ]);
    const billing = (await as('mira').query(api.tools.get, { slug: 'billing' }))?.id;
    if (!billing) throw new Error('No billing');
    const again = { toolId: billing, level: 'change' as const, reason: 'Refund' };
    const requestId = await as('mira').mutation(api.requests.make, again);
    const subject = { type: 'person' as const, id: await personId('mira') };
    const decision = { type: 'open' as const, subject, level: 'look' as const };
    await as('selin').mutation(api.requests.decide, { requestId, seen: { level: 'change', version: 0 }, decision });
    const opened = await as('mira').query(api.activity.opened, {});
    expect(opened.map(({ kind, level }) => [kind, level])).toEqual([
      ['opened', 'look'],
      ['declined', 'change'],
    ]);
    expect(await as('selin').query(api.activity.opened, {})).toEqual([]);
  });
});

test('my activity says “for you”, while the AI app and an admin read the name', async () => {
  const { as, agentOf, personId } = await newCompanyWithAgents();
  const { call } = await agentOf('mira');
  const said = '"Issue refunds" in Billing admin is locked for Mira Adler.';
  expect(
    (await call('billing_create_refund', { ride: '88213', rider: 'Jule Peters', amount: '14.20' })).text,
  ).toContain(said);
  const paginationOpts = { numItems: 1, cursor: null };
  const [own] = (await as('mira').query(api.activity.mine, { paginationOpts })).page;
  expect(own.problem).toContain('“Issue refunds” in Billing admin is locked for you.');
  const viewId = await as('jonas').mutation(api.activity.openRecord, {
    personId: await personId('mira'),
    reason: 'A question about a refund',
  });
  const view = await as('jonas').query(api.activity.record, { viewId, paginationOpts });
  expect(view.page[0].problem).toContain(said);
});
