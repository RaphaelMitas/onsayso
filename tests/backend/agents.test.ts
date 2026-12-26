import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { newCompanyWithAgents } from './agent';

const appUrl = 'https://access.rackline.example';
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const jule = { rider: 'Jule Peters', email: 'jule@new.example' };
const amir = { rider: 'Amir Sadeghi', email: 'amir@new.example' };

afterEach(() => {
  vi.useRealTimers();
});

type Company = Awaited<ReturnType<typeof newCompanyWithAgents>>;

async function openBilling({ decide, personId, waitingRequest }: Company, level: 'look' | 'change') {
  const requestId = await waitingRequest();
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', requestId, { type: 'open', subject, level });
  return requestId;
}

const actionsIn = (text: string): { action: string; now: string }[] =>
  JSON.parse(text).flatMap((tool: { actions: { action: string; now: string }[] }) => tool.actions);

describe('the person sees the link before the agent waits', () => {
  test('the answer says what to write, and waiting starts only when the person has the link', async () => {
    const { agentOf, waitingCheck } = await newCompanyWithAgents();
    const { call, client } = await agentOf('mira');
    const waitFor = (await client.listTools()).tools.find(({ name }) => name === 'wait_for');
    expect(waitFor?.inputSchema.required).toEqual(['id']);
    const asked = await call('rider_edit_rider_email', jule);
    const { id } = await waitingCheck('mira');
    expect(asked.text).toContain(`Write to Mira Adler, as normal text outside of any tool call`);
    expect(asked.text).toContain(`${appUrl}/checks/${id}`);
    const early = await call('wait_for', { id });
    expect(early.text).toContain('Nobody has decided yet.');
    expect(early.text).toContain(
      `Change the email of Jule Peters to jule@new.example needs your OK: ${appUrl}/checks/${id}`,
    );
  });

  test('the same for a request, whose link goes to the owner', async () => {
    const { agentOf, waitingRequest } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const id = await waitingRequest();
    const { text } = await call('wait_for', { id });
    expect(text).toContain(
      `Selin Kaya has not decided about Billing admin yet. The request is here: ${appUrl}/requests/${id}`,
    );
  });

  test('only the first wait returns at once, the second one really waits', async () => {
    const { as, agentOf, waitingCheck, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', jule);
    const { id } = await waitingCheck('mira');
    await call('wait_for', { id });
    const second = call('wait_for', { id });
    await new Promise((resolve) => setTimeout(resolve, 100));
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await runScheduled();
    expect((await second).text).toContain('Mira Adler said yes and it is done.');
  });

  test('two waiting changes share one link', async () => {
    const { agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', jule);
    expect((await call('rider_edit_rider_email', amir)).text).toContain(`2 changes need your OK: ${appUrl}/checks\n`);
  });

  test('an app that can open pages opens the check and gets the result in the same call', async () => {
    const { as, agentOf, agentWith, waitingCheck } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    const opened: string[] = [];
    const { call } = await agentWith(key, async (url) => {
      opened.push(url);
      const { id } = await waitingCheck('mira');
      await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
      return 'accept';
    });
    const { text } = await call('rider_edit_rider_email', jule);
    expect(opened).toEqual([expect.stringContaining(`${appUrl}/checks/`)]);
    expect(text).toContain('The email of Jule Peters is now jule@new.example');
  });

  test('an app that could not show the page still gets the link as text, for the same check', async () => {
    const { as, agentOf, agentWith } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    const { call } = await agentWith(key, async () => 'cancel');
    const { text } = await call('rider_edit_rider_email', jule);
    const waiting = await as('mira').query(api.checks.waiting, {});
    expect(waiting).toHaveLength(1);
    expect(text).toContain(`${appUrl}/checks/${waiting[0].id}`);
  });
});

test('find_tools says for every action what happens for this person, and never blames the owner', async () => {
  const { as, toolId, actionId, agentOf } = await newCompanyWithAgents();
  const { call } = await agentOf('mira');
  const rider = await toolId('rider');
  await as('mira').mutation(api.agentSettings.set, { toolId: rider, action: 'find_ride', choice: 'never' });
  await as('priya').mutation(api.tools.updateAction, {
    actionId: await actionId('tickets', 'find_tickets'),
    check: 'people',
  });
  await as('tomasz').mutation(api.tools.updateAction, {
    actionId: await actionId('dock', 'dock_status'),
    enabled: false,
  });
  const actions = actionsIn((await call('find_tools')).text);
  const now = (name: string) => actions.find(({ action }) => action === name)?.now;
  expect(now('tickets_create_ticket')).toBe('runs directly');
  expect(now('rider_edit_rider_email')).toBe('runs after an OK from Mira Adler');
  expect(now('tickets_find_tickets')).toContain('for people only');
  expect(now('rider_find_ride')).toContain('turned off for AI apps by Mira Adler, not by the owner');
  expect(now('rider_find_ride')).toContain(`${appUrl}/tools/rider`);
  expect(now('dock_dock_status')).toContain('turned off for everyone. Tomasz Brandt');
  expect(now('billing_create_refund')).toContain('locked. Selin Kaya decides');
  const refused = await call('rider_find_ride', { ride: '88213' });
  expect(refused.text).toContain(`Only Mira Adler can turn it on again: ${appUrl}/tools/rider`);
  expect(refused.text).not.toContain('Lena');
});

test('locked actions show their fields and how to ask for just one time', async () => {
  const { agentOf } = await newCompanyWithAgents();
  const { call } = await agentOf('mira');
  const locked = JSON.parse((await call('find_tools', { words: 'refund' })).text)[0].actions;
  expect(locked.find(({ action }: { action: string }) => action === 'billing_create_refund')).toMatchObject({
    now: expect.stringContaining('action "billing_create_refund" and the input you know'),
    input: { required: ['ride', 'rider', 'amount'] },
  });
  expect((await call('billing_find_payment', { ride: '88213' })).text).toContain('One yes covers both.');
});

test('what no yes can open is said first, and nobody is asked for it', async () => {
  const { t, as, toolId, actionId, agentOf } = await newCompanyWithAgents();
  const { call } = await agentOf('mira');
  const billing = await toolId('billing');
  await as('mira').mutation(api.agentSettings.set, { toolId: billing, action: 'find_payment', choice: 'never' });
  const refunds = await actionId('billing', 'create_refund');
  await as('selin').mutation(api.tools.updateAction, { actionId: refunds, check: 'people' });
  await t.run(async (ctx) => {
    for (const { _id } of await ctx.db.query('requests').take(10)) await ctx.db.delete('requests', _id);
  });
  const actions = actionsIn((await call('find_tools', { words: 'refund' })).text);
  const now = (name: string) => actions.find(({ action }) => action === name)?.now;
  expect(now('billing_create_refund')).toContain('for people only');
  expect(now('billing_create_refund')).toContain('Selin Kaya decides who can do it in the browser');
  expect(now('billing_find_payment')).toContain('turned off for AI apps by Mira Adler');
  const asking = { tool: 'billing', level: 'change', reason: 'Refund ride 88213', input: { ride: '88213' } };
  for (const [action, says] of [
    ['billing_create_refund', 'for people only'],
    ['billing_find_payment', 'Only Mira Adler can turn it on again'],
  ]) {
    const answer = await call('request_access', { ...asking, action });
    expect(answer.failed).toBe(true);
    expect(answer.text).toContain(says);
  }
  expect(await t.run(async (ctx) => await ctx.db.query('requests').first())).toBeNull();
});

describe('after the owner said yes', () => {
  test('waiting returns the actions with their inputs, and the news is not repeated', async () => {
    const company = await newCompanyWithAgents();
    const { call } = await company.agentOf('mira');
    const id = await openBilling(company, 'change');
    const { text } = await call('wait_for', { id });
    expect(text).toContain('Selin Kaya opened Billing admin: look up and change things');
    expect(text).toContain('"action": "billing_create_refund"');
    expect(text).toContain('"runs after an OK from Mira Adler"');
    expect(text).toContain('"Amount in euros, for example 14.20"');
    expect((await call('billing_find_payment', { ride: '88213' })).text).not.toContain('News');
  });

  test('less than asked says so', async () => {
    const company = await newCompanyWithAgents();
    const { call } = await company.agentOf('mira');
    const id = await openBilling(company, 'look');
    const { text } = await call('wait_for', { id });
    expect(text).toContain('less than you asked for');
    expect(text).toContain('Do not ask again unless they want you to');
    expect(text).not.toContain('"runs after an OK');
  });

  test('an agent that stopped waiting hears it with its next call, once, and only that agent', async () => {
    const company = await newCompanyWithAgents();
    const claude = await company.agentOf('mira');
    const cursor = await company.agentOf('mira', 'Cursor');
    await openBilling(company, 'change');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3 * 60 * 60_000 });
    expect((await cursor.call('tickets_find_tickets')).text).not.toContain('News');
    const { text } = await claude.call('tickets_find_tickets');
    expect(text).toContain('Dock 14 offline');
    expect(text).toContain('Billing admin was opened 3 hours ago');
    expect(text).toContain('You wanted it for: "Refund ride 88213, the dock never locked."');
    expect((await claude.call('tickets_find_tickets')).text).not.toContain('News');
  });
});

describe('the reason an agent gives', () => {
  const why = 'Jule wrote that the old address is gone.';

  test('is shown with the question, never sent to the tool and never needed', async () => {
    const { t, as, agentOf, waitingCheck, runScheduled, lastCalls } = await newCompanyWithAgents();
    const { call, client } = await agentOf('mira');
    const { tools } = await client.listTools();
    const fields = (name: string) => tools.find((tool) => tool.name === name)?.inputSchema;
    expect(fields('rider_edit_rider_email')).toMatchObject({ properties: { why: {} }, required: ['rider', 'email'] });
    expect(fields('rider_find_ride')?.properties).not.toHaveProperty('why');
    await call('rider_edit_rider_email', { ...jule, why });
    const check = await waitingCheck('mira');
    expect(check.why).toBe(why);
    expect(check.facts.map(({ label }) => label)).toEqual(['Rider', 'Email']);
    expect(await t.run(async (ctx) => (await ctx.db.get('checks', check.id))?.input)).toBe(JSON.stringify(jule));
    await as('mira').mutation(api.checks.decide, { checkId: check.id, go: true, remember: false });
    await runScheduled();
    expect((await lastCalls())[0]).toMatchObject({ status: 'done', why });
  });

  test('is hidden when it holds a secret, and forgotten when the tool keeps no inputs', async () => {
    const { as, toolId, agentOf, waitingCheck, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await as('lena').mutation(api.tools.update, { toolId: await toolId('rider'), logInputs: false });
    await call('rider_edit_rider_email', { ...jule, why });
    const { id } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: false, remember: false });
    expect((await lastCalls())[0].why).toBeUndefined();
    await call('rider_edit_rider_email', { ...amir, why: 'The password: hunter2' });
    expect((await waitingCheck('mira')).why).toBe('hidden');
  });
});

describe('everything that waits for one person', () => {
  test('is told apart by its values and can be agreed to together, by nobody else', async () => {
    const { t, as, agentOf, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', jule);
    await call('rider_edit_rider_email', { ...jule, email: 'peters@new.example' });
    await call('rider_edit_rider_email', amir);
    const waiting = await as('mira').query(api.checks.waiting, {});
    expect(waiting.map(({ confirmLabel }) => confirmLabel)).toEqual([
      'Change the email of Amir Sadeghi to amir@new.example',
      'Change the email of Jule Peters to peters@new.example',
      'Change the email of Jule Peters to jule@new.example',
    ]);
    const [last, ...first] = waiting.map(({ id }) => id);
    await as('lena').mutation(api.checks.decideAll, { checkIds: [last, ...first] });
    await as('mira').mutation(api.checks.decide, { checkId: last, go: false, remember: false });
    await as('mira').mutation(api.checks.decideAll, { checkIds: [last, ...first] });
    await runScheduled();
    const states = await t.run(async (ctx) =>
      (await ctx.db.query('calls').order('desc').take(3)).map(({ status, confirmedAt }) => [
        status,
        Boolean(confirmedAt),
      ]),
    );
    expect(states).toEqual([
      ['stopped', false],
      ['done', true],
      ['done', true],
    ]);
  });

  test('an action without its own sentence shows its first values', async () => {
    const { t, agentOf, waitingCheck, actionId } = await newCompanyWithAgents();
    const id = await actionId('rider', 'edit_rider_email');
    await t.run(async (ctx) => await ctx.db.patch('actions', id, { confirmLabel: undefined }));
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', jule);
    expect(await waitingCheck('mira')).toMatchObject({
      confirmLabel: 'Change a rider’s email: Jule Peters, jule@new.example',
      yesLabel: 'Change a rider’s email',
    });
  });
});

describe('problems come up before anybody is asked', () => {
  test.each([
    { action: 'rider_edit_rider_email', input: { ...jule, email: 'jule.at.home' }, says: 'Field "email"' },
    {
      action: 'rider_edit_rider_email',
      input: { ...jule, rider: 'Jule Petersen' },
      says: 'no rider called Jule Petersen',
    },
  ])('$says', async ({ action, input, says }) => {
    const { as, agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const answer = await call(action, input);
    expect(answer).toMatchObject({ failed: true });
    expect(answer.text).toContain(says);
    expect(await as('mira').query(api.checks.waiting, {})).toEqual([]);
  });

  test('a ride is paid back once, and the sample tool changes nothing while it only checks', async () => {
    const { t, as, agentOf, waitingCheck, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('selin');
    const refunds = async () =>
      await t.run(async (ctx) =>
        (await ctx.db.query('sampleRecords').take(50)).filter(({ detail }) => detail.startsWith('Refund')),
      );
    expect((await call('billing_create_refund', { ...refund, amount: 'a lot' })).text).toContain(
      'Expected: Amount in euros, for example 14.20.',
    );
    expect((await call('billing_create_refund', { ...refund, amount: '142' })).text).toContain('cost 14.20 euros');
    await call('billing_create_refund', { ...refund, amount: '5' });
    expect(await refunds()).toHaveLength(0);
    const { id } = await waitingCheck('selin');
    await as('selin').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await runScheduled();
    expect(await refunds()).toHaveLength(1);
    const second = await call('billing_create_refund', { ...refund, amount: '3' });
    expect(second.text).toContain('Ride 88213 was already refunded by Selin Kaya just now');
    expect(await waitingCheck('selin')).toBeUndefined();
  });
});

describe('"from now on, without asking"', () => {
  async function letClaudeEdit(company: Company) {
    const { as, agentOf, waitingCheck, runScheduled } = company;
    const claude = await agentOf('mira', 'Claude');
    await claude.call('rider_edit_rider_email', jule);
    const { id } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: true });
    await runScheduled();
    return claude;
  }

  test('is for that app only, shows on the tool, and can be taken back', async () => {
    const company = await newCompanyWithAgents();
    const { as, agentOf, toolId } = company;
    const claude = await letClaudeEdit(company);
    const cursor = await agentOf('mira', 'Cursor');
    expect((await claude.call('rider_edit_rider_email', amir)).text).toContain('is now amir@new.example');
    expect((await cursor.call('rider_edit_rider_email', jule)).text).toContain('needs an OK');
    const rider = await toolId('rider');
    expect((await as('mira').query(api.tools.get, { slug: 'rider' }))?.choices).toEqual({});
    const [setting] = await as('mira').query(api.agentSettings.apps, { toolId: rider });
    expect(setting).toMatchObject({ action: 'edit_rider_email', app: 'Claude' });
    await as('lena').mutation(api.agentSettings.askAgain, { settingId: setting.id });
    expect(await as('mira').query(api.agentSettings.apps, { toolId: rider })).toHaveLength(1);
    await as('mira').mutation(api.agentSettings.askAgain, { settingId: setting.id });
    expect((await claude.call('rider_edit_rider_email', amir)).text).toContain('needs an OK');
  });

  test('two keys with the same name are two apps, and the record tells them apart', async () => {
    const { t, as, personId, toolId, lastCalls } = await newCompanyWithAgents();
    const mira = await personId('mira');
    const keys: Id<'agentKeys'>[] = await t.run(async (ctx) => [
      await ctx.db.insert('agentKeys', { personId: mira, name: 'Claude', hash: 'one', revoked: false }),
      await ctx.db.insert('agentKeys', { personId: mira, name: 'Claude', hash: 'two', revoked: false }),
    ]);
    const start = async (keyId: Id<'agentKeys'>) =>
      await t.mutation(internal.calls.start, {
        personId: mira,
        agent: { name: 'Claude', verified: false, keyId },
        name: 'rider_edit_rider_email',
        input: JSON.stringify(jule),
      });
    const asked = await start(keys[0]);
    if (asked.type !== 'ask') throw new Error('Nobody was asked');
    expect((await lastCalls())[0].keyId).toBe(keys[0]);
    await as('mira').mutation(api.checks.decide, { checkId: asked.checkId, go: true, remember: true });
    expect((await start(keys[0])).type).toBe('run');
    expect((await start(keys[1])).type).toBe('ask');
    const apps = await as('mira').query(api.agentSettings.apps, { toolId: await toolId('rider') });
    expect(apps.map(({ app }) => app)).toEqual(['Claude']);
  });

  test('ends when the owner makes the rule stricter, also after it is loosened again', async () => {
    const company = await newCompanyWithAgents();
    const { as, actionId } = company;
    const claude = await letClaudeEdit(company);
    const edit = await actionId('rider', 'edit_rider_email');
    await as('lena').mutation(api.tools.updateAction, { actionId: edit, check: 'always' });
    await as('lena').mutation(api.tools.updateAction, { actionId: edit, check: 'ask' });
    expect((await claude.call('rider_edit_rider_email', amir)).text).toContain('needs an OK');
  });

  test('"Go ahead" is for the apps connected when it was chosen, and "never" beats everything', async () => {
    const company = await newCompanyWithAgents();
    const { as, toolId, agentOf } = company;
    const place = { toolId: await toolId('rider'), key: 'edit_rider_email' };
    const cursor = await agentOf('mira', 'Cursor');
    await as('mira').mutation(api.agentSettings.set, { toolId: place.toolId, action: place.key, choice: 'run' });
    const later = await agentOf('mira', 'Windsurf');
    expect((await cursor.call('rider_edit_rider_email', amir)).text).toContain('is now amir@new.example');
    expect((await later.call('rider_edit_rider_email', amir)).text).toContain('needs an OK');
    const { id } = await company.waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: false, remember: false });
    await as('mira').mutation(api.agentSettings.set, { toolId: place.toolId, action: place.key, choice: 'ask' });
    const claude = await letClaudeEdit(company);
    await as('mira').mutation(api.agentSettings.set, { toolId: place.toolId, action: place.key, choice: 'never' });
    expect((await claude.call('rider_edit_rider_email', amir)).text).toContain('off for AI apps');
  });
});

describe('an app that calls and calls', () => {
  const find = (id: number) => ({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name: 'tickets_find_tickets', arguments: {} },
  });

  async function runaway(count: number) {
    const company = await newCompanyWithAgents();
    const looping = await company.agentOf('mira', 'Claude');
    const answers = await Promise.all(
      Array.from({ length: count }, (_, id) => company.post('/mcp', find(id), looping.key)),
    );
    const slowed = answers.filter(({ status }) => status === 429).length;
    const calls = await company.t.run(async (ctx) => await ctx.db.query('calls').order('desc').take(1000));
    const refused = calls.filter(({ status }) => status === 'refused');
    return { ...company, looping, slowed, refused };
  }

  test('is slowed down first, with one line in the record for all of it', async () => {
    const { as, slowed, refused } = await runaway(300);
    expect(slowed).toBeGreaterThan(10);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ agent: 'Claude', toolName: 'Tickets', actionTitle: 'Find tickets' });
    expect(await as('mira').query(api.loops.paused, {})).toEqual([]);
  });

  test('is paused when it does not stop, the person sees it and can let it go on', async () => {
    const { t, as, agentOf, looping, refused } = await runaway(450);
    expect(refused).toHaveLength(1);
    const [pause] = await as('mira').query(api.loops.paused, {});
    expect(pause.agent).toBe('Claude');
    expect(pause.until).toBeGreaterThan(Date.now() + 9 * 60_000);
    expect(await as('lena').query(api.loops.paused, {})).toEqual([]);
    await expect(as('mira').query(api.loops.recent, {})).rejects.toThrow('Only admins');
    expect(await as('jonas').query(api.loops.recent, {})).toMatchObject([
      { person: { name: 'Mira Adler' }, detail: expect.stringContaining('Claude made far too many calls') },
    ]);
    const mails = await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').take(500)).filter(({ name }) => name.startsWith('notify')),
    );
    expect(mails.map(({ args }) => args[0].mails)).toMatchObject([
      [{ to: ['jonas@rackline.example'], subject: 'Claude of Mira Adler looked stuck and was paused' }],
    ]);
    const stopped = await looping.call('tickets_find_tickets');
    expect(stopped).toMatchObject({ failed: true });
    expect(stopped.text).toContain('paused for 10 more minutes');
    const other = await agentOf('mira', 'Cursor');
    expect((await other.call('tickets_find_tickets')).failed).toBe(false);
    await expect(as('lena').mutation(api.loops.goOn, { pauseId: pause.id })).rejects.toThrow('not paused');
    await as('mira').mutation(api.loops.goOn, { pauseId: pause.id });
    expect((await looping.call('tickets_find_tickets')).failed).toBe(false);
  });

  test('50 look ups at the same time all work and are all counted', async () => {
    const { t, as, agentOf, runScheduled, toolId } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const answers = await Promise.all(Array.from({ length: 50 }, () => call('tickets_find_tickets')));
    expect(answers.filter(({ failed }) => failed)).toEqual([]);
    await runScheduled();
    const tickets = await toolId('tickets');
    const row = await t.run(async (ctx) =>
      (await ctx.db.query('usage').take(20)).find((each) => each.toolId === tickets),
    );
    expect(row?.uses).toBe(2190);
    expect(await as('mira').query(api.loops.paused, {})).toEqual([]);
  });
});

test('the same change with its fields in another order waits only once', async () => {
  const { agentOf, as } = await newCompanyWithAgents();
  const { call } = await agentOf('selin');
  const { ride, rider, amount } = refund;
  await call('billing_create_refund', { ride, rider, amount });
  await call('billing_create_refund', { amount, rider, ride });
  expect(await as('selin').query(api.checks.waiting, {})).toHaveLength(1);
});
