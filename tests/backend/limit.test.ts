import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import type { Limit, Use } from '@/convex/lib/limitRule';
import { amountOf, judgePast, limitFieldsOf, overLimit, unitOf } from '@/convex/lib/limitRule';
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
    currency: null,
    about: about('a'),
    state: 'ahead',
    ...change,
  });

  test('the same rider adds up, also when a colleague asks, and a new day starts after 24 hours', () => {
    const before = use({ at: now - HOUR, person: 'selin', amount: 40 });
    expect(overLimit(limit, use({}), [before])).toMatchObject({ type: 'together', sum: 60 });
    expect(overLimit(limit, use({ about: about('b') }), [before])).toBeNull();
    expect(overLimit(limit, use({}), [{ ...before, at: now - 24 * HOUR }])).toBeNull();
  });

  test('the count is for each person and does not start again at midnight', () => {
    const five = Array.from({ length: 5 }, (_, index) =>
      use({ at: now - 23 * HOUR + index, amount: 1, about: about(`other ${index}`) }),
    );
    expect(overLimit(limit, use({}), five)).toMatchObject({ type: 'count', number: 6 });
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
    currency: null,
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

describe('currency', () => {
  const schemaWith = (hint: string) =>
    JSON.stringify({
      type: 'object',
      properties: {
        amount: { type: 'integer', description: hint },
        currency: { type: 'string' },
        customer: { type: 'string' },
      },
      required: ['amount', 'currency', 'customer'],
    });
  const inEuros = { ...limit, currency: 'EUR' };
  const use = (currency: string | null): Use => ({
    at: 1,
    person: 'greta',
    amount: 20,
    currency,
    about: [{ field: 'customer', value: 'a' }],
    state: 'ahead',
  });

  test('only the currency of the limit goes ahead', () => {
    expect(overLimit(inEuros, use('EUR'), [])).toBeNull();
    for (const other of ['USD', '']) expect(overLimit(inEuros, use(other), [])).toEqual({ type: 'currency' });
    expect(overLimit(limit, use('EUR'), [])).toEqual({ type: 'currency' });
    expect(overLimit(inEuros, use('EUR'), [use('USD')])).toMatchObject({ type: 'unclear' });
  });

  test('the unit says the currency, and when the smallest unit is meant', () => {
    expect(unitOf(schemaWith('How much'), inEuros)).toBe('EUR');
    expect(unitOf(schemaWith('Amount in cents'), inEuros)).toBe('EUR cents');
    expect(unitOf(schemaWith('Amount in the smallest currency unit'), inEuros)).toBe('in the smallest unit of EUR');
  });

  test('the owner has to fix one, and an AI app can’t use another', async () => {
    const { t, as, refund, pay, call } = await companyWithLimit();
    await t.run(async (ctx) => await ctx.db.patch('actions', refund, { inputSchema: currencySchema }));
    const save = async (currency?: string) =>
      await as('selin').mutation(api.tools.updateAction, {
        actionId: refund,
        check: 'limit',
        limit: { ...limit, currency },
      });
    await expect(save()).rejects.toThrow('Choose the currency');
    await save('eur');
    const small = { ...jule, amount: '14.20' };
    expect((await pay(small)).text).toContain('Missing: currency');
    expect((await call('billing_create_refund', { ...small, currency: 'KWD' })).text).toContain(
      'Only EUR can go ahead',
    );
    expect((await call('billing_create_refund', { ...small, currency: 'EUR' })).failed).toBe(false);
  });
});

test('a small refund goes ahead, a big one waits for the owner and then runs once', async () => {
  const { pay, ask, inbox, decide, personId, waitingCheck, lastCalls } = await companyWithLimit();
  expect(await pay({ ...jule, amount: '14.20' })).toMatchObject({ failed: false });
  const big = { ride: '90003', rider: 'Ben Auer', amount: '380.00' };
  const refused = await pay(big);
  expect(refused.failed).toBe(true);
  expect(refused.text).toContain('380 euros is above the limit of 50 euros.');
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
    'For the same rider, 30 euros went out in the last 24 hours. Together that is 60 euros',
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
  expect(last.find(({ failed }) => failed)?.text).toContain('This is number 4 in 24 hours. The limit is 3');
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
    expect(small.text).toContain('120 euros already went out or wait for a yes. Together that is 160 euros');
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
  expect(third.text).toContain('60 euros went ahead for everyone together. The limit for that is 70 euros');
});

test('a day with more uses than can be added up asks, also when many of them were in the browser', async () => {
  const { t, refund, pay, toolId, personId } = await companyWithLimit();
  const call = {
    personId: await personId('greta'),
    toolId: await toolId('billing'),
    actionId: refund,
    toolName: 'Billing admin',
    actionTitle: 'Issue refunds',
    agent: 'Browser',
    agentVerified: true,
    door: 'browser' as const,
    account: 'none' as const,
    status: 'done' as const,
  };
  await t.run(async (ctx) => {
    for (let index = 0; index < 1000; index += 1) await ctx.db.insert('calls', call);
  });
  expect((await pay({ ...jule, amount: '14.20' })).text).toContain('too many');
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
