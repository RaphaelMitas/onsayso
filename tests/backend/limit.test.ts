import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import type { Limit, Use } from '@/convex/lib/limitRule';
import { amountOf, judgePast, limitFieldsOf, overLimit } from '@/convex/lib/limitRule';
import { loosens } from '@/convex/lib/changeWords';
import { newCompanyWithAgents } from './agent';

const HOUR = 60 * 60_000;
const limit: Limit = { field: 'amount', amount: 50, perDay: 5, total: 250 };
const currencySchema = JSON.stringify({
  type: 'object',
  properties: Object.fromEntries(['ride', 'rider', 'amount', 'currency'].map((name) => [name, { type: 'string' }])),
  required: ['ride', 'rider', 'amount', 'currency'],
});
const jule = { ride: '88213', rider: 'Jule Peters' };
const payments = [
  { ride: '90001', rider: 'Ada Kern', paid: '40.00' },
  { ride: '90002', rider: 'Ada Kern', paid: '40.00' },
  { ride: '90003', rider: 'Ben Auer', paid: '380.00' },
  ...[4, 5, 6, 7, 8, 9].map((each) => ({ ride: `9000${each}`, rider: `Rider ${each}`, paid: '30.00' })),
];

async function companyWithLimit(change: Partial<Limit> = {}) {
  const company = await newCompanyWithAgents();
  const { t, as, actionId } = company;
  await t.run(async (ctx) => {
    for (const { ride, rider, paid } of payments) {
      const detail = `${rider}, ${paid} euros, paid by card.`;
      await ctx.db.insert('sampleRecords', { slug: 'billing', title: ride, detail });
    }
  });
  const refund = await actionId('billing', 'create_refund');
  await as('selin').mutation(api.tools.updateAction, {
    actionId: refund,
    check: 'limit',
    limit: { ...limit, ...change },
  });
  const { call, client } = await company.agentOf('greta');
  const pay = async (input: { ride: string; rider: string; amount: string }) =>
    await call('billing_create_refund', input);
  const ask = async (input: Record<string, unknown>) =>
    await call('request_access', {
      tool: 'billing',
      level: 'change',
      reason: 'The ride did not work.',
      action: 'billing_create_refund',
      input,
    });
  const inbox = async () => (await as('selin').query(api.requests.inbox, {})).yours.filter((each) => each.isBeyond);
  return { ...company, refund, call, client, pay, ask, inbox };
}

test.each(['14,20', '1.000', '50 EUR', '€5', '-5', '5e1', '0', '', ' 5', '٥', '0x10', 'Infinity', '1.2.3'])(
  'the amount "%s" is not read as a number',
  (text) => {
    expect(amountOf(text)).toBeNull();
  },
);

test.each([-5, 0, 1e21, Number.NaN, 0.005, null, undefined, true, [5], { value: 5 }])(
  'the value %s is not read as an amount',
  (value) => {
    expect(amountOf(value)).toBeNull();
  },
);

test('plain numbers are read, as text and as numbers', () => {
  expect(['14.20', '50', '7.5', 14.2, 50].map(amountOf)).toEqual([14.2, 50, 7.5, 14.2, 50]);
});

test('finds the amount in a schema, but not in words that only contain it', () => {
  const properties = {
    refund_amount: { type: 'string', description: 'Amount in euros' },
    account: { type: 'string' },
    pieces: { type: 'integer' },
    summary: { type: 'string' },
  };
  const schema = JSON.stringify({ type: 'object', properties, required: ['refund_amount', 'account', 'summary'] });
  expect(limitFieldsOf(schema).map(({ name, unit }) => [name, unit])).toEqual([
    ['refund_amount', 'euros'],
    ['pieces', null],
  ]);
  expect(limitFieldsOf(schema)[0].whom).toEqual(['account', 'summary']);
});

describe('what counts together', () => {
  const now = 1_000 * HOUR;
  const about = (value: string) => [{ field: 'rider', value }];
  const use = (change: Partial<Use>): Use => ({
    at: now,
    person: 'greta',
    amount: 20,
    about: about('a'),
    state: 'ahead',
    ...change,
  });

  test('the same rider adds up, also when a colleague asks, and a new day starts after 24 hours', () => {
    const before = use({ at: now - HOUR, person: 'selin', amount: 40 });
    expect(overLimit(limit, use({}), [before])).toEqual({ type: 'together', field: 'rider' });
    expect(overLimit(limit, use({ about: about('b') }), [before])).toBeNull();
    expect(overLimit(limit, use({}), [{ ...before, at: now - 24 * HOUR }])).toBeNull();
  });

  test('the count is for each person and does not start again at midnight', () => {
    const five = Array.from({ length: 5 }, (_, index) =>
      use({ at: now - 23 * HOUR + index, amount: 1, about: about(`other ${index}`) }),
    );
    expect(overLimit(limit, use({}), five)).toEqual({ type: 'count' });
    expect(overLimit(limit, use({ person: 'selin' }), five)).toBeNull();
  });

  test('an earlier use that can’t be read asks', () => {
    expect(overLimit(limit, use({}), [use({ at: now - 1, amount: null })])).toMatchObject({ type: 'unclear' });
    expect(overLimit(limit, use({}), [use({ at: now - 1, amount: null, about: null })])).toMatchObject({
      type: 'unclear',
    });
  });

  test('an action that does not say who it is for adds up everything of one person', () => {
    const before = use({ at: now - HOUR, amount: 40, about: [] });
    expect(overLimit(limit, use({ about: [] }), [before])).toMatchObject({ type: 'together' });
    expect(overLimit(limit, use({ about: [], person: 'selin' }), [before])).toBeNull();
  });

  test('cents add up exactly', () => {
    const before = [use({ at: now - 2, amount: 28.1 })];
    expect(overLimit(limit, use({ amount: 21.9 }), before)).toBeNull();
    expect(overLimit(limit, use({ amount: 21.91 }), before)).toMatchObject({ type: 'together' });
  });
});

describe('everyone together', () => {
  const use = (index: number, change: Partial<Use> = {}): Use => ({
    at: index,
    person: `person ${index}`,
    amount: 50,
    about: [{ field: 'rider', value: String(index) }],
    state: 'ahead',
    ...change,
  });

  test('the total stops many people who each stay below their own number', () => {
    const uses = Array.from({ length: 8 }, (_, index) => use(index));
    expect(judgePast(limit, uses).map(({ over }) => over?.type ?? 'ahead')).toEqual([
      ...Array.from({ length: 5 }, () => 'ahead'),
      ...Array.from({ length: 3 }, () => 'total'),
    ]);
  });

  test('what had a yes does not use up the total', () => {
    const before = [use(1, { amount: 5000, state: 'yes' }), use(2, { amount: 5000, state: 'waiting' })];
    expect(overLimit(limit, use(3), before)).toBeNull();
  });
});

test('a small refund goes ahead, a big one waits for the owner and then runs once', async () => {
  const { pay, ask, inbox, decide, personId, waitingCheck, lastCalls } = await companyWithLimit();
  expect(await pay({ ...jule, amount: '14.20' })).toMatchObject({ failed: false });
  const big = { ride: '90003', rider: 'Ben Auer', amount: '380.00' };
  const refused = await pay(big);
  expect(refused.failed).toBe(true);
  expect(refused.text).toContain('This is above the limit of 50 euros.');
  expect(refused.text).toContain('call request_access');
  expect(await waitingCheck('greta')).toBeUndefined();

  expect((await ask(big)).text).toContain('Asked Selin Kaya about Billing admin: Refund €380.00 to Ben Auer');
  const [request] = await inbox();
  await expect(decide('greta', request.id, { type: 'once' })).rejects.toThrow(
    'Only the owner of this tool or an admin',
  );
  const subject = { type: 'person' as const, id: await personId('greta') };
  const forever = { type: 'open' as const, subject, level: 'change' as const };
  await expect(decide('selin', request.id, forever)).rejects.toThrow('above the limit');
  await decide('selin', request.id, { type: 'once' });
  expect((await pay({ ...big, amount: '379.00' })).failed).toBe(true);
  expect(await pay(big)).toMatchObject({ failed: false });
  expect((await lastCalls())[0]).toMatchObject({ status: 'done' });
  expect((await pay(big)).failed).toBe(true);
});

test('splitting one refund does not get around the limit', async () => {
  const { pay } = await companyWithLimit();
  expect((await pay({ ride: '90001', rider: 'Ada Kern', amount: '30.00' })).failed).toBe(false);
  const second = await pay({ ride: '90002', rider: ' ada  KERN', amount: '30.00' });
  expect(second.failed).toBe(true);
  expect(second.text).toContain(
    'Together with what went out in 24 hours or waits for the same rider, this is above the limit of 50 euros.',
  );
});

test('the number a day holds for all AI apps of a person, also when they come at once', async () => {
  const { pay, agentOf, call } = await companyWithLimit({ perDay: 3 });
  const small = (each: number) => ({ ride: `9000${each}`, rider: `Rider ${each}`, amount: '5.00' });
  const together = await call('run_action', {
    actions: [4, 5].map((each) => ({ action: 'billing_create_refund', input: small(each) })),
  });
  expect(together.failed).toBe(false);
  const other = await agentOf('greta', 'Cursor');
  const last = await Promise.all([pay(small(6)), other.call('billing_create_refund', small(7))]);
  expect(last.map(({ failed }) => failed).sort()).toEqual([false, true]);
  expect(last.find(({ failed }) => failed)?.text).toContain('Only 3 in 24 hours can go ahead for each person.');
});

test('an amount that can’t be read asks, and the AI app learns how to write it', async () => {
  const { pay } = await companyWithLimit();
  const comma = await pay({ ...jule, amount: '14,20' });
  expect(comma.failed).toBe(true);
  expect(comma.text).toContain('It has to be a plain number like 14.20');
  expect((await pay({ ...jule, amount: '14.20' })).failed).toBe(false);
});

test('a missing amount never reaches the owner as a yes to anything', async () => {
  const { ask, inbox, call } = await companyWithLimit();
  expect((await ask({ ...jule })).text).toContain('Missing: amount');
  expect(await inbox()).toEqual([]);
  expect((await call('billing_create_refund', jule)).text).toContain('Missing: amount');
});

test('allowed once without an amount does not open more than the limit', async () => {
  const { agentOf, waitingRequest, decide } = await companyWithLimit();
  const { call } = await agentOf('mira');
  const known = { ride: '90003', rider: 'Ben Auer' };
  const wanted = { tool: 'billing', level: 'change', action: 'billing_create_refund', reason: 'The ride failed.' };
  await call('request_access', { ...wanted, input: known });
  await decide('selin', await waitingRequest(), { type: 'once' });
  const filled = { ...known, amount: '380.00' };
  expect((await call('billing_create_refund', filled)).text).toContain('above the limit');
  expect((await call('request_access', { ...wanted, input: filled })).text).toContain('Refund €380.00 to Ben Auer');
});

test('nobody but the owner or an admin changes a limit, and people can only be stricter', async () => {
  const { as, refund, pay, toolId, waitingCheck } = await companyWithLimit();
  const higher = { actionId: refund, check: 'limit' as const, limit: { ...limit, amount: 5000 } };
  await expect(as('greta').mutation(api.tools.updateAction, higher)).rejects.toThrow();
  const choose = async (choice: 'run' | 'ask' | 'never') =>
    await as('greta').mutation(api.agentSettings.set, {
      toolId: await toolId('billing'),
      action: 'create_refund',
      choice,
    });
  await choose('run');
  expect((await pay({ ride: '90003', rider: 'Ben Auer', amount: '60.00' })).failed).toBe(true);
  await choose('ask');
  await pay({ ...jule, amount: '14.20' });
  const check = await waitingCheck('greta');
  expect(check).toMatchObject({ confirmLabel: 'Refund €14.20 to Jule Peters', canRemember: false });
  await choose('never');
  expect((await pay({ ...jule, amount: '14.20' })).failed).toBe(true);
});

test('no AI app gets a way to set a limit, and it reads the rule in plain words', async () => {
  const { client, call } = await companyWithLimit();
  const { tools } = await client.listTools();
  expect(tools.map(({ name }) => name).filter((name) => /limit/.test(name))).toEqual([]);
  expect(tools.find(({ name }) => name === 'billing_create_refund')?.description).toContain(
    'Goes ahead up to 50 euros each, and in 24 hours 5 for each person and 250 euros for everyone together',
  );
  expect((await call('find_tools', { words: 'refund' })).text).toContain('Do not split it');
});

test('above their own limit, the owner gives an OK, without another person', async () => {
  const { agentOf, waitingCheck, as, runScheduled, lastCalls } = await companyWithLimit();
  const { call } = await agentOf('selin');
  const big = await call('billing_create_refund', { ride: '90003', rider: 'Ben Auer', amount: '380.00' });
  expect(big.text).toContain('needs an OK from Selin Kaya');
  const { id: checkId } = await waitingCheck('selin');
  await as('selin').mutation(api.checks.decide, { checkId, go: true, remember: false });
  await runScheduled();
  expect((await lastCalls())[0]).toMatchObject({ status: 'done' });
});

test('two big ones wait next to each other, and opening the tool for more people answers neither', async () => {
  const { ask, inbox, as, toolId, groupId } = await companyWithLimit();
  await ask({ ride: '90003', rider: 'Ben Auer', amount: '380.00' });
  await ask({ ride: '90003', rider: 'Ben Auer', amount: '200.00' });
  await ask({ ride: '90003', rider: 'Ben Auer', amount: '200.00' });
  expect(await inbox()).toHaveLength(2);
  const subject = { type: 'group' as const, id: await groupId('Support') };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'change' });
  expect(await inbox()).toHaveLength(2);
});

test('a limit needs the record of what was sent', async () => {
  const { as, refund, toolId } = await companyWithLimit();
  const billing = await toolId('billing');
  const record = async (logInputs: boolean) =>
    await as('selin').mutation(api.tools.update, { toolId: billing, logInputs });
  await expect(record(false)).rejects.toThrow('has a limit');
  await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
  await record(false);
  await expect(
    as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'limit', limit }),
  ).rejects.toThrow('needs the record');
});

test('the owner sees past amounts without names, and the same rule judges them', async () => {
  const { as, refund, toolId } = await companyWithLimit();
  await expect(as('greta').query(api.pastUses.list, { actionId: refund, field: 'amount' })).rejects.toThrow();
  const { uses, people } = await as('selin').query(api.pastUses.list, { actionId: refund, field: 'amount' });
  expect(uses).toHaveLength(50);
  expect(people).toBe(
    (await as('selin').query(api.tools.whoCanUse, { toolId: await toolId('billing') })).counts.change,
  );
  expect(JSON.stringify(uses)).not.toContain('Kern');
  const asked = judgePast(limit, uses).flatMap(({ over }) => over ?? []);
  expect(asked.map(({ type }) => type).sort()).toEqual(['amount', 'amount', 'count', 'together']);
});

describe('what still waits', () => {
  const big = { ride: '88121', rider: 'Theo Marten', amount: '120.00' };
  const rest = { ...big, amount: '40.00' };

  test('while a big one waits for the owner, a small one for the same ride asks too', async () => {
    const { pay, ask, inbox, agentOf, decide } = await companyWithLimit();
    await ask(big);
    const small = await pay(rest);
    expect(small.failed).toBe(true);
    expect(small.text).toContain('waits for the same ride, this is above the limit');
    expect((await pay({ ...jule, amount: '14.20' })).failed).toBe(false);
    const [request] = await inbox();
    await decide('selin', request.id, { type: 'once' });
    const colleague = await agentOf('selin', 'Cursor');
    expect((await colleague.call('billing_create_refund', rest)).text).toContain('needs an OK from Selin Kaya');
    expect((await pay(rest)).failed).toBe(true);
    expect((await pay(big)).failed).toBe(false);
  });

  test('the owner’s own big one that waits for an OK counts as well', async () => {
    const { agentOf, waitingCheck, pay } = await companyWithLimit();
    const { call } = await agentOf('selin');
    await call('billing_create_refund', big);
    expect((await call('billing_create_refund', rest)).text).toContain('needs an OK from Selin Kaya');
    expect((await pay(rest)).failed).toBe(true);
    expect(await waitingCheck('selin')).toBeDefined();
  });

  test('sending the same one again while it waits stays the same one', async () => {
    const { as, toolId, pay } = await companyWithLimit();
    const mine = { toolId: await toolId('billing'), action: 'create_refund', choice: 'ask' as const };
    await as('greta').mutation(api.agentSettings.set, mine);
    const half = { ride: '90001', rider: 'Ada Kern', amount: '30.00' };
    for (const sent of [await pay(half), await pay(half)]) expect(sent.text).toContain('needs an OK from Greta');
    expect(await as('greta').query(api.checks.waiting, {})).toHaveLength(1);
  });
});

describe('several held OKs together', () => {
  const small = (each: number) => ({ ride: `9000${each}`, rider: `Rider ${each}`, amount: '30.00' });

  async function held(change: Partial<Limit>, inputs: { ride: string; rider: string; amount: string }[]) {
    const company = await companyWithLimit(change);
    const { as, refund, pay, toolId, runScheduled } = company;
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
    for (const input of inputs) await pay(input);
    await as('greta').mutation(api.agentSettings.set, {
      toolId: await toolId('billing'),
      action: 'create_refund',
      choice: 'ask',
    });
    await as('selin').mutation(api.tools.updateAction, {
      actionId: refund,
      check: 'limit',
      limit: { ...limit, ...change },
    });
    const checkIds = (await as('greta').query(api.checks.waiting, {})).map(({ id }) => id);
    expect(checkIds).toHaveLength(inputs.length);
    const endings = async () => {
      await runScheduled();
      const calls = await company.lastCalls(inputs.length);
      return calls.map(({ status }) => status).sort();
    };
    return { ...company, checkIds, endings };
  }

  const cases = [
    { name: 'the number for each person', change: { perDay: 2 }, inputs: [4, 5, 6, 7].map(small) },
    { name: 'the total for everyone', change: { total: 70 }, inputs: [4, 5, 6, 7].map(small) },
  ];

  test.each(cases)('pressed all at once, they stop at $name', async ({ change, inputs }) => {
    const { as, checkIds, endings } = await held(change, inputs);
    await as('greta').mutation(api.checks.decideAll, { checkIds });
    expect(await endings()).toEqual(['done', 'done', 'refused', 'refused']);
  });

  test.each(cases)('pressed one by one at the same moment, they stop at $name', async ({ change, inputs }) => {
    const { as, checkIds, endings } = await held(change, inputs);
    await Promise.all(
      checkIds.map((checkId) => as('greta').mutation(api.checks.decide, { checkId, go: true, remember: false })),
    );
    expect(await endings()).toEqual(['done', 'done', 'refused', 'refused']);
  });

  test('two parts for the same rider do not both go out', async () => {
    const parts = [
      { ride: '90001', rider: 'Ada Kern', amount: '30.00' },
      { ride: '90002', rider: 'Ada Kern', amount: '30.00' },
    ];
    const { as, checkIds, endings } = await held({}, parts);
    await as('greta').mutation(api.checks.decideAll, { checkIds });
    expect(await endings()).toEqual(['done', 'refused']);
  });
});

test('the total holds across people and apps', async () => {
  const { pay, agentOf, as, toolId, personId } = await companyWithLimit({ total: 70 });
  const subject = { type: 'person' as const, id: await personId('mira') };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'change' });
  const small = (each: number) => ({ ride: `9000${each}`, rider: `Rider ${each}`, amount: '30.00' });
  expect((await pay(small(4))).failed).toBe(false);
  const { call } = await agentOf('mira');
  expect((await call('billing_create_refund', small(5))).failed).toBe(false);
  const third = await call('billing_create_refund', small(6));
  expect(third.text).toContain('Only 70 euros in 24 hours can go ahead for everyone together.');
});

test('the owner reads what went ahead in the last 24 hours, and nobody else does', async () => {
  const { as, pay } = await companyWithLimit();
  expect(await as('selin').query(api.pastUses.wentAhead, {})).toEqual([]);
  await pay({ ride: '90004', rider: 'Rider 4', amount: '12.50' });
  await pay({ ride: '90005', rider: 'Rider 5', amount: '7.30' });
  expect(await as('selin').query(api.pastUses.wentAhead, {})).toMatchObject([
    { title: 'Issue refunds', count: 2, sum: '19.80 euros' },
  ]);
  expect(await as('greta').query(api.pastUses.wentAhead, {})).toEqual([]);
});

test('after a yes to a small one, the owner is offered a limit, but not after a big one', async () => {
  const { as, refund, agentOf, decide, personId } = await companyWithLimit();
  await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
  const offerAfter = async (person: string, input: Record<string, string>) => {
    const { call } = await agentOf(person);
    await call('request_access', {
      tool: 'billing',
      level: 'change',
      reason: 'The ride did not work.',
      action: 'billing_create_refund',
      input,
    });
    const id = await personId(person);
    const { yours } = await as('selin').query(api.requests.inbox, {});
    const details = await Promise.all(
      yours.map(async (each) => await as('selin').query(api.requests.get, { requestId: each.id })),
    );
    const request = details.find((each) => each?.person.id === id);
    if (!request) throw new Error(`${person} did not ask`);
    expect(request.limitOffer).toBeNull();
    await decide('selin', request.id, { type: 'once' });
    expect((await as(person).query(api.requests.get, { requestId: request.id }))?.limitOffer).toBeNull();
    return (await as('selin').query(api.requests.get, { requestId: request.id }))?.limitOffer;
  };
  expect(await offerAfter('mira', { ...jule, amount: '14.20' })).toEqual({
    action: 'create_refund',
    upTo: '50 euros',
    ahead: 46,
    of: 50,
  });
  expect(await offerAfter('noor', { ride: '90003', rider: 'Ben Auer', amount: '380.00' })).toBeNull();
});

test('a total below one single use is refused', async () => {
  const { as, refund } = await companyWithLimit();
  const change = { actionId: refund, check: 'limit' as const, limit: { ...limit, total: 40 } };
  await expect(as('selin').mutation(api.tools.updateAction, change)).rejects.toThrow('at least as much');
});

describe('the same one never goes out twice', () => {
  const small = { ride: '90004', rider: 'Rider 4', amount: '12.00' };

  async function waitingThenRaised() {
    const company = await companyWithLimit({ amount: 5 });
    const { as, refund, pay, ask, inbox } = company;
    expect((await pay(small)).failed).toBe(true);
    const { text } = await ask(small);
    const [request] = await inbox();
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'limit', limit });
    return { ...company, text, request };
  }

  test.each(['12.00', '12'])('a waiting request closes when the same one, sent as %s, goes ahead', async (amount) => {
    const { pay, inbox, request, decide, call, as } = await waitingThenRaised();
    expect((await pay({ ...small, amount })).failed).toBe(false);
    expect(await inbox()).toEqual([]);
    await expect(decide('selin', request.id, { type: 'once' })).rejects.toThrow('already decided');
    expect((await call('wait_for', { id: request.id })).text).toContain('The same one went ahead already');
    const closed = await as('selin').query(api.requests.get, { requestId: request.id });
    expect(closed).toMatchObject({ status: 'withdrawn', undoUntil: null });
  });

  test('it also closes when the rule is no longer a limit and the person said yes', async () => {
    const { as, refund, pay, inbox, waitingCheck, request, runScheduled } = await waitingThenRaised();
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
    await pay(small);
    expect((await inbox()).map(({ id }) => id)).toEqual([request.id]);
    const { id: checkId } = await waitingCheck('greta');
    await as('greta').mutation(api.checks.decide, { checkId, go: true, remember: false });
    await runScheduled();
    expect(await inbox()).toEqual([]);
  });

  test('a yes that was not used yet ends when the same one goes ahead by itself', async () => {
    const { t, pay, request, decide } = await waitingThenRaised();
    await decide('selin', request.id, { type: 'once' });
    expect((await pay({ ...small, amount: '12' })).failed).toBe(false);
    expect(await t.run(async (ctx) => await ctx.db.query('passes').collect())).toEqual([]);
  });

  test('a held OK ends when the same one goes ahead by itself', async () => {
    const { as, refund, pay, waitingCheck } = await companyWithLimit();
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
    await pay(small);
    expect(await waitingCheck('greta')).toBeDefined();
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'limit', limit });
    expect((await pay(small)).failed).toBe(false);
    expect(await waitingCheck('greta')).toBeUndefined();
  });

  test('raising the limit lets the one through that waits', async () => {
    const { as, refund, pay, ask, inbox } = await companyWithLimit();
    const big = { ride: '88121', rider: 'Theo Marten', amount: '120.00' };
    await ask(big);
    const higher = { ...limit, amount: 200 };
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'limit', limit: higher });
    expect((await pay(big)).failed).toBe(false);
    expect(await inbox()).toEqual([]);
  });

  test('a colleague can’t close it, but the owner sees that the same ride was paid', async () => {
    const { as, agentOf, inbox, request } = await waitingThenRaised();
    const { call } = await agentOf('selin');
    const facts = async () => await as('selin').query(api.requests.get, { requestId: request.id });
    expect((await facts())?.already).toBeNull();
    expect((await call('billing_create_refund', small)).failed).toBe(false);
    expect(await inbox()).toHaveLength(1);
    expect((await facts())?.already).toContain('For the same ride, 12 euros already went out');
    expect((await as('greta').query(api.requests.get, { requestId: request.id }))?.already).toBeNull();
  });
});

describe('yeses for the same one', () => {
  test('two spellings that both got a yes go out once', async () => {
    const { pay, ask, inbox, decide } = await companyWithLimit();
    const big = { ride: '90003', rider: 'Ben Auer' };
    await ask({ ...big, amount: '380.00' });
    await ask({ ...big, amount: '380' });
    for (const { id } of await inbox()) await decide('selin', id, { type: 'once' });
    expect((await pay({ ...big, amount: '380.00' })).text).toContain('Refunded');
    expect((await pay({ ...big, amount: '380' })).text).toContain('above the limit');
  });

  test('a yes that leaves the amount open can be used and stops nobody else', async () => {
    const { agentOf, waitingRequest, decide, pay } = await companyWithLimit();
    const { call } = await agentOf('mira');
    const known = { ride: '90001', rider: 'Ada Kern' };
    const wanted = { tool: 'billing', level: 'change', action: 'billing_create_refund', reason: 'The ride failed.' };
    await call('request_access', { ...wanted, input: known });
    await decide('selin', await waitingRequest(), { type: 'once' });
    expect((await pay({ ...known, ride: '90002', amount: '5.00' })).failed).toBe(false);
    const filled = await call('billing_create_refund', { ...known, amount: '12.00' });
    expect(filled.text).toContain('needs an OK from Mira Adler');
  });

  test('the owner reads that a ride was paid, also when the amount can’t be read', async () => {
    const { as, ask, pay, inbox, decide } = await companyWithLimit();
    const big = { ride: '90003', rider: 'Ben Auer' };
    await ask({ ...big, amount: '380,00' });
    const [first] = await inbox();
    await decide('selin', first.id, { type: 'once' });
    expect((await pay({ ...big, amount: '380,00' })).failed).toBe(false);
    await ask({ ...big, amount: '380.00' });
    const [second] = await inbox();
    const seen = await as('selin').query(api.requests.get, { requestId: second.id });
    expect(seen?.already).toContain('For the same ride, an amount that can’t be read for sure already went out');
  });
});

describe('who reads what', () => {
  test('no refusal says what others paid out', async () => {
    const { pay, agentOf, as, toolId, personId, inbox } = await companyWithLimit({ total: 60 });
    const subject = { type: 'person' as const, id: await personId('mira') };
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'change' });
    await pay({ ride: '90001', rider: 'Ada Kern', amount: '37.40' });
    const { call } = await agentOf('mira');
    for (const rider of ['Ada Kern', 'Rider 9']) {
      const input = { ride: '1', rider, amount: '49.00' };
      const refused = await call('billing_create_refund', input);
      expect(refused.failed).toBe(true);
      expect(refused.text).not.toMatch(/37|86/);
      const reason = 'The ride failed.';
      const asked = { tool: 'billing', level: 'change', action: 'billing_create_refund', reason, input };
      expect((await call('request_access', asked)).text).not.toMatch(/37|86/);
    }
    for (const { id } of await inbox()) {
      const seen = await as('mira').query(api.requests.get, { requestId: id });
      expect(JSON.stringify(seen)).not.toMatch(/37\.40|86\.40/);
    }
  });

  test('the owner reads no sum of a person, and a decided request says nothing new', async () => {
    const { pay, ask, inbox, as, decide } = await companyWithLimit({ perDay: 2 });
    for (const each of [4, 5]) await pay({ ride: `9000${each}`, rider: `Rider ${each}`, amount: '10.00' });
    await ask({ ride: '90006', rider: 'Rider 6', amount: '10.00' });
    const [{ id: requestId }] = await inbox();
    const seen = async () => await as('selin').query(api.requests.get, { requestId });
    const { beyond, already } = (await seen()) ?? {};
    expect([beyond, already]).toEqual(['Only 2 in 24 hours can go ahead for each person.', null]);
    await decide('selin', requestId, { type: 'decline' });
    await as('selin').query(api.tools.get, { slug: 'billing' });
    await ask({ ride: '90006', rider: 'Rider 6', amount: '11.00' });
    expect((await seen())?.already).toBeNull();
  });
});

describe('many at once', () => {
  async function filled(
    rows: { status: 'done' | 'unknown'; door: 'agent' | 'browser'; paid: string; count: number }[],
  ) {
    const company = await companyWithLimit();
    const { t, refund, personId, toolId } = company;
    const people = await Promise.all(['mira', 'jonas', 'tomasz'].map(personId));
    const billing = await toolId('billing');
    await t.run(async (ctx) => {
      let ride = 0;
      for (const { status, door, paid, count } of rows) {
        for (let index = 0; index < count; index += 1) {
          ride += 1;
          await ctx.db.insert('calls', {
            personId: people[index % people.length],
            toolId: billing,
            actionId: refund,
            toolName: 'Billing admin',
            actionTitle: 'Issue refunds',
            agent: 'Claude',
            agentVerified: true,
            door,
            account: 'none',
            status,
            byLimit: true,
            inputs: JSON.stringify({ ride: `r${ride}`, rider: `Many ${ride}`, amount: paid }),
          });
        }
      }
    });
    return company;
  }

  test('a day with more uses than can be added up asks, and the page says so', async () => {
    const { pay, as, refund } = await filled([{ status: 'done', door: 'agent', paid: '0.01', count: 1000 }]);
    expect((await pay({ ...jule, amount: '14.20' })).text).toContain('too many');
    const { isTooMany } = await as('selin').query(api.pastUses.list, { actionId: refund, field: 'amount' });
    expect(isTooMany).toBe(true);
  });

  test('uses in the browser don’t get in the way', async () => {
    const { pay } = await filled([{ status: 'done', door: 'browser', paid: '0.01', count: 1000 }]);
    expect((await pay({ ...jule, amount: '14.20' })).failed).toBe(false);
  });

  test('old ones don’t drop out of the total when many had no clear answer', async () => {
    const { pay } = await filled([
      { status: 'done', door: 'agent', paid: '50.00', count: 5 },
      { status: 'done', door: 'agent', paid: '0.01', count: 500 },
      { status: 'unknown', door: 'agent', paid: '0.01', count: 500 },
    ]);
    expect((await pay({ ...jule, amount: '14.20' })).text).toContain('Only 250 euros in 24 hours');
  });

  test('the page judges a busy day like the gate does', async () => {
    const { as, refund, pay } = await filled([{ status: 'done', door: 'agent', paid: '2.00', count: 300 }]);
    expect((await pay({ ...jule, amount: '14.20' })).text).toContain('Only 250 euros in 24 hours');
    const { uses } = await as('selin').query(api.pastUses.list, { actionId: refund, field: 'amount' });
    const judged = judgePast({ ...limit, perDay: 50 }, uses);
    expect(judged).toHaveLength(50);
    expect(new Set(judged.map(({ over }) => over?.type))).toEqual(new Set(['count']));
    const byTotal = judgePast({ ...limit, perDay: 1000 }, uses);
    expect(new Set(byTotal.map(({ over }) => over?.type))).toEqual(new Set(['total']));
  });

  test('unused yeses for other actions and long lists of requests hide nothing', async () => {
    const { t, pay, ask, inbox, decide, actionId, personId, toolId, refund } = await companyWithLimit();
    const other = await actionId('tickets', 'create_ticket');
    const greta = await personId('greta');
    const tickets = await toolId('tickets');
    await ask({ ride: '88121', rider: 'Theo Marten', amount: '120.00' });
    const [request] = await inbox();
    await decide('selin', request.id, { type: 'once' });
    const rest = { ride: '88121', rider: 'Theo Marten', amount: '40.00' };
    await t.run(async (ctx) => {
      const pass = await ctx.db.query('passes').first();
      if (!pass) throw new Error('no yes was given');
      const { _id, _creationTime, ...kept } = pass;
      await ctx.db.delete('passes', _id);
      expect(_creationTime).toBeGreaterThan(0);
      const asked = { personId: greta, toolId: tickets, level: 'change' as const, reason: 'x', escalated: false };
      const requestId = await ctx.db.insert('requests', { ...asked, status: 'withdrawn' });
      const place = { personId: greta, toolId: tickets, actionId: other, requestId };
      for (let index = 0; index < 500; index += 1) await ctx.db.insert('passes', { ...kept, ...place });
      await ctx.db.insert('passes', kept);
    });
    expect((await pay(rest)).failed).toBe(true);
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('passes').collect()) await ctx.db.delete('passes', _id);
      const billing = (await ctx.db.get('actions', refund))?.toolId;
      if (!billing) throw new Error('no billing');
      const row = { personId: greta, toolId: billing, level: 'change' as const, reason: 'x', escalated: false };
      for (let index = 0; index < 200; index += 1) await ctx.db.insert('requests', { ...row, status: 'waiting' });
    });
    expect((await pay(rest)).text).toContain('too many');
  });
});

describe('what a schema says', () => {
  const schemaOf = (properties: Record<string, { type: string; description?: string }>) =>
    JSON.stringify({ type: 'object', properties, required: Object.keys(properties) });

  test('an ID is never the amount, and what sounds like an amount comes first', () => {
    const fields = limitFieldsOf(
      schemaOf({ customer_id: { type: 'integer' }, days: { type: 'integer' }, amount_paid: { type: 'number' } }),
    );
    expect(fields.map(({ name }) => name)).toEqual(['amount_paid', 'days']);
    expect(fields[0].whom).toEqual(['customer id']);
  });

  test('an action with a currency gets no limit', async () => {
    const { t, as, refund, pay } = await companyWithLimit();
    const text = { type: 'string' };
    const inputSchema = schemaOf({ ride: text, rider: text, amount: text, currency: text });
    await as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'always' });
    await t.run(async (ctx) => await ctx.db.patch('actions', refund, { inputSchema }));
    const action = (await as('selin').query(api.tools.get, { slug: 'billing' }))?.actions.find(
      ({ id }) => id === refund,
    );
    expect(action).toMatchObject({ limitFields: [], hasCurrency: true });
    const save = as('selin').mutation(api.tools.updateAction, { actionId: refund, check: 'limit', limit });
    await expect(save).rejects.toThrow('Choose a limit.');
    expect((await pay({ ...jule, amount: '14.20' })).text).toContain('Missing: currency');
    expect(limitFieldsOf(schemaOf({ amount: { type: 'number', description: 'ISO 4217 currency code' } }))).toEqual([]);
  });

  test('two customers given as objects are two', async () => {
    const { t, refund, call, ask } = await companyWithLimit();
    const inputSchema = schemaOf({
      customer: { type: 'object' },
      ride: { type: 'string' },
      amount: { type: 'string' },
    });
    await t.run(async (ctx) => await ctx.db.patch('actions', refund, { inputSchema }));
    const pay = async (id: string, ride: string) =>
      (await call('billing_create_refund', { customer: { id }, ride, amount: '30.00' })).text;
    await ask({ customer: { id: 'one' }, ride: '1', amount: '120.00' });
    expect(await pay('two', '2')).not.toContain('above the limit');
    expect(await pay('one', '3')).toContain('the same customer');
  });

  test('one use with long texts does not make everything ask', async () => {
    const { t, refund, call, pay, lastCalls } = await companyWithLimit();
    const text = { type: 'string' };
    const notes = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((name) => [name, text]));
    const properties = { ...notes, ride: text, rider: text, amount: text };
    const inputSchema = JSON.stringify({ type: 'object', properties, required: ['ride', 'rider', 'amount'] });
    await t.run(async (ctx) => await ctx.db.patch('actions', refund, { inputSchema }));
    const long = Object.fromEntries(Object.keys(notes).map((name) => [name, 'word '.repeat(110)]));
    const input = { ...long, ride: '90004', rider: 'Rider 4', amount: '10.00' };
    expect((await call('billing_create_refund', input)).failed).toBe(false);
    expect((await lastCalls())[0].inputs).toContain('more than fits');
    expect((await pay({ ...jule, amount: '10.00' })).failed).toBe(false);
  });
});

test('a changed field of a connector ends the limit until the owner sets a new one', async () => {
  const { as, actionId, agentOf, toolId, personId } = await companyWithLimit();
  const { key, connectorId } = await as('jonas').action(api.connectors.create, { name: 'Office two' });
  const field = (description: string) => ({ type: 'string', description });
  const offer = (properties: Record<string, unknown>) => [
    {
      slug: 'payroll',
      name: 'Payroll',
      description: 'Pays people.',
      actions: [
        {
          name: 'pay',
          title: 'Pay a bonus',
          description: 'Pays a bonus.',
          level: 'change' as const,
          inputSchema: JSON.stringify({ type: 'object', properties, required: ['to', 'amount'] }),
        },
      ],
    },
  ];
  const before = { to: field('Who'), amount: field('Amount in cents') };
  await as('jonas').mutation(api.connectors.announce, { key, offers: offer(before) });
  const ownerId = await personId('selin');
  await as('jonas').mutation(api.connectors.addTool, { connectorId, offer: 'payroll', ownerId });
  const pay = await actionId('payroll', 'pay');
  const cents = { field: 'amount', amount: 5000, perDay: 5, total: 25_000 };
  await as('selin').mutation(api.tools.updateAction, { actionId: pay, check: 'limit', limit: cents });
  const subject = { type: 'person' as const, id: await personId('greta') };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('payroll'), subject, level: 'change' });

  const after = { to: field('Who'), amount: field('Amount in euros'), bonus: field('More') };
  await as('jonas').mutation(api.connectors.announce, { key, offers: offer(after) });
  await as('selin').mutation(api.tools.updateAction, { actionId: pay, enabled: true });
  const action = (await as('selin').query(api.tools.get, { slug: 'payroll' }))?.actions[0];
  expect(action).toMatchObject({ check: 'limit', limit: null });
  const { call } = await agentOf('greta');
  const refused = await call('payroll_pay', { to: 'Ada', amount: '5' });
  expect(refused.failed).toBe(true);
  expect(refused.text).toContain('its limit ended until the owner sets a new one');
  expect((await call('find_tools', { words: 'bonus' })).text).toContain('The owner decides about each one');
});

test('an opening can still be undone after the person asked for a big one', async () => {
  const { as, agentOf, waitingRequest, decide, personId } = await companyWithLimit();
  const { call } = await agentOf('mira');
  await call('request_access', { tool: 'billing', level: 'change', reason: 'I do refunds now.' });
  const first = await waitingRequest();
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', first, { type: 'open', subject, level: 'change' });
  const input = { ride: '90003', rider: 'Ben Auer', amount: '380.00' };
  const big = { tool: 'billing', level: 'change', reason: 'The ride failed.', action: 'billing_create_refund', input };
  await call('request_access', big);
  expect((await as('selin').mutation(api.requests.undo, { requestIds: [first] })).undone).toBe(1);
});

test('going from a limit to asking the person loosens the big ones', () => {
  const change = 'change' as const;
  const after = (check: 'run' | 'ask' | 'always' | 'people') =>
    loosens({ level: change, check: 'limit' }, { level: change, check });
  expect([after('run'), after('ask'), after('always'), after('people')]).toEqual([true, true, true, false]);
});

test('the worst case counts everyone who can run the action, also those who only look things up', async () => {
  const { as, refund, toolId } = await companyWithLimit();
  const billing = await toolId('billing');
  await as('selin').mutation(api.grants.set, { toolId: billing, subject: { type: 'everyone' }, level: 'look' });
  const people = async () => (await as('selin').query(api.pastUses.list, { actionId: refund, field: 'amount' })).people;
  const before = await people();
  await as('jonas').mutation(api.tools.updateAction, { actionId: refund, level: 'look' });
  const { total } = await as('selin').query(api.tools.whoCanUse, { toolId: billing });
  expect(await people()).toBe(total);
  expect(total).toBeGreaterThan(before);
});

test('the owner reads that a sum can’t be read instead of a wrong one', async () => {
  const { t, as, pay } = await companyWithLimit();
  await pay({ ...jule, amount: '14.20' });
  await t.run(async (ctx) => {
    const call = await ctx.db.query('calls').order('desc').first();
    if (call) await ctx.db.patch('calls', call._id, { counted: undefined, inputs: '{"amount":"380,00"}' });
  });
  expect(await as('selin').query(api.pastUses.wentAhead, {})).toMatchObject([{ count: 1, sum: null }]);
});
