import { describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { keptText } from '@/convex/lib/mask';
import { newCompanyWithAgents } from './agent';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const email = { rider: 'Jule Peters', email: 'jule@new.example' };

describe('what an agent sees', () => {
  test('exactly the actions its person can use, plus the built-in tools', async () => {
    const { agentOf } = await newCompanyWithAgents();
    const { names, client } = await agentOf('mira');
    expect((await names()).sort()).toEqual([
      'dock_dock_status',
      'find_tools',
      'request_access',
      'rider_edit_rider_email',
      'rider_find_ride',
      'run_action',
      'tickets_create_ticket',
      'tickets_find_tickets',
      'wait_for',
    ]);
    const ride = (await client.listTools()).tools.find((tool) => tool.name === 'rider_find_ride');
    expect(ride).toMatchObject({ annotations: { readOnlyHint: true }, inputSchema: { required: ['ride'] } });
    expect(client.getInstructions()).toContain('Mira Adler');
  });

  test('find_tools shows locked tools with the person who decides', async () => {
    const { agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const [billing] = JSON.parse((await call('find_tools', { words: 'refund' })).text);
    expect(billing).toMatchObject({ tool: 'billing', access: 'locked', decides: 'Selin Kaya' });
    expect(billing.actions.every((action: { usable: boolean }) => !action.usable)).toBe(true);
  });

  test('turned off actions and paused tools disappear and refuse', async () => {
    const { as, toolId, agentOf } = await newCompanyWithAgents();
    const agent = await agentOf('mira');
    await as('mira').mutation(api.agentSettings.set, {
      toolId: await toolId('rider'),
      action: 'find_ride',
      choice: 'never',
    });
    await as('priya').mutation(api.tools.update, { toolId: await toolId('tickets'), status: 'paused' });
    const seen = await agent.names();
    expect(seen).not.toContain('rider_find_ride');
    expect(seen).not.toContain('tickets_find_tickets');
    expect((await agent.call('rider_find_ride', { ride: '88213' })).text).toContain('turned "Look up a ride" off');
    expect((await agent.call('tickets_find_tickets')).text).toContain('not available right now');
  });
});

describe('who is calling', () => {
  test('no key, a wrong key and a revoked key are turned away', async () => {
    const { as, post, agentOf, personId } = await newCompanyWithAgents();
    const ping = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    const nobody = await post('/mcp', ping);
    expect(nobody.status).toBe(401);
    expect(nobody.headers.get('WWW-Authenticate')).toContain('/.well-known/oauth-protected-resource');
    expect((await post('/mcp', ping, 'kl_wrong')).status).toBe(401);
    const { key } = await agentOf('mira');
    const [saved] = (await as('mira').query(api.connection.get, {})).apps.filter(({ keyId }) => keyId !== null);
    await as('mira').mutation(api.agentKeys.disconnect, { personId: await personId('mira'), app: saved.app });
    expect((await post('/mcp', ping, key)).status).toBe(401);
  });

  test('the key itself is never stored', async () => {
    const { t, agentOf } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    const stored = await t.run(async (ctx) => JSON.stringify(await ctx.db.query('agentKeys').take(10)));
    expect(stored).not.toContain(key);
  });

  test('a paused person loses the agent at once', async () => {
    const { as, personId, post, agentOf } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    await as('jonas').mutation(api.people.update, { personId: await personId('mira'), status: 'suspended' });
    expect((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, key)).status).toBe(401);
  });

  test('too many requests are slowed down', async () => {
    const { post, agentOf } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    const ping = () => post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, key);
    const answers = await Promise.all(Array.from({ length: 260 }, ping));
    const slowed = answers.filter(({ status }) => status === 429);
    expect(slowed.length).toBeGreaterThan(0);
    expect(Number(slowed[0].headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});

describe('running an action', () => {
  test('a look up runs, is recorded and counted', async () => {
    const { t, agentOf, lastCalls, toolId, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('mira', 'Claude on my laptop');
    expect((await call('rider_find_ride', { ride: '88213' })).text).toContain('The dock never locked');
    const [recorded] = await lastCalls();
    expect(recorded).toMatchObject({
      agent: 'Claude on my laptop',
      agentVerified: false,
      door: 'agent',
      status: 'done',
      inputs: '{"ride":"88213"}',
    });
    expect(JSON.stringify(recorded)).not.toContain('The dock never locked');
    const rider = await toolId('rider');
    await runScheduled();
    const usage = await t.run(async (ctx) =>
      (await ctx.db.query('usage').take(20)).find((row) => row.toolId === rider),
    );
    expect(usage?.agents.Claude).toBe(513);
  });

  test('a personal key name never reaches the usage numbers', async () => {
    const { t, agentOf, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('mira', '$Müllers Helfer');
    expect((await call('tickets_find_tickets')).failed).toBe(false);
    await runScheduled();
    const agents = await t.run(async (ctx) =>
      (await ctx.db.query('usage').take(20)).flatMap((row) => Object.keys(row.agents)),
    );
    expect(agents).toContain('Other AI apps');
    expect(agents.join()).not.toContain('Helfer');
  });

  test('a locked action names the owner and is recorded as refused', async () => {
    const { agentOf, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    for (const answer of [
      await call('billing_create_refund', refund),
      await call('run_action', { action: 'billing_create_refund', input: refund }),
    ]) {
      expect(answer.failed).toBe(true);
      expect(answer.text).toContain('Selin Kaya');
      expect(answer.text).toContain('request_access');
    }
    expect(await lastCalls(2)).toMatchObject([{ status: 'refused' }, { status: 'refused' }]);
  });

  test('access that was removed is refused on the next call', async () => {
    const { as, toolId, groupId, agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    expect((await call('rider_find_ride', { ride: '88213' })).failed).toBe(false);
    await as('lena').mutation(api.grants.set, {
      toolId: await toolId('rider'),
      subject: { type: 'group', id: await groupId('Support') },
      level: null,
    });
    expect((await call('rider_find_ride', { ride: '88213' })).text).toContain('locked for Mira Adler');
  });

  test('wrong inputs never reach the tool', async () => {
    const { agentOf } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    expect((await call('rider_find_ride')).text).toContain('Missing: ride (Ride number)');
    expect((await call('rider_find_ride', { ride: 1 })).text).toContain('Field "ride"');
    expect((await call('rider_find_ride', { ride: '1', admin: true })).text).toContain('no field "admin"');
  });

  test('secrets in inputs are hidden, and tools can keep inputs out of the record', async () => {
    const { as, toolId, agentOf, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('tickets_create_ticket', { title: 'Card 4111 1111 1111 1111 fails', detail: 'password: hunter2' });
    expect((await lastCalls())[0].inputs).toBe('{"title":"hidden","detail":"hidden"}');
    await as('priya').mutation(api.tools.update, { toolId: await toolId('tickets'), logInputs: false });
    await call('tickets_create_ticket', { title: 'Quiet' });
    expect((await lastCalls())[0].inputs).toBeUndefined();
  });
});

describe('asking the person first', () => {
  test('approved changes run once with the exact input, and the result can be read again', async () => {
    const { runScheduled, t, as, agentOf, waitingCheck, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const asked = await call('rider_edit_rider_email', email);
    expect(asked.text).toContain('has not happened yet: Change the email of Jule Peters');
    expect(asked.text).toContain('https://access.rackline.example/checks/');
    expect((await lastCalls())[0].status).toBe('waiting');

    await call('rider_edit_rider_email', email);
    expect(await as('mira').query(api.checks.waiting, {})).toHaveLength(1);

    const check = await waitingCheck('mira');
    expect(check).toMatchObject({
      agent: 'Claude',
      canRemember: true,
      facts: [
        { label: 'Rider', value: 'Jule Peters' },
        { label: 'Email', value: 'jule@new.example' },
      ],
    });
    const decision = { checkId: check.id, go: true, remember: false };
    await as('mira').mutation(api.checks.decide, decision);
    await expect(as('mira').mutation(api.checks.decide, decision)).rejects.toThrow('already decided');
    await runScheduled();

    for (const again of [1, 2]) {
      expect((await call('wait_for', { id: check.id })).text, `read ${again}`).toContain('is now jule@new.example');
    }
    expect((await lastCalls())[0].status).toBe('done');
    const changed = await t.run(async (ctx) =>
      (await ctx.db.query('sampleRecords').take(50)).filter(({ title }) => title === 'Jule Peters'),
    );
    expect(changed).toHaveLength(1);
  });

  test('nobody else can see, decide or collect it', async () => {
    const { as, agentOf, waitingCheck } = await newCompanyWithAgents();
    const mira = await agentOf('mira');
    const lena = await agentOf('lena');
    await mira.call('rider_edit_rider_email', email);
    const { id } = await waitingCheck('mira');
    for (const other of ['lena', 'jonas']) {
      expect(await as(other).query(api.checks.get, { checkId: id })).toBeNull();
      await expect(as(other).mutation(api.checks.decide, { checkId: id, go: true, remember: false })).rejects.toThrow(
        'no longer exists',
      );
    }
    expect((await lena.call('wait_for', { id })).text).toContain('nothing to wait for');
  });

  test('access is checked again when the person says yes', async () => {
    const { runScheduled, t, as, toolId, groupId, agentOf, waitingCheck, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', email);
    const { id } = await waitingCheck('mira');
    await as('lena').mutation(api.grants.set, {
      toolId: await toolId('rider'),
      subject: { type: 'group', id: await groupId('Support') },
      level: 'look',
    });
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: true });
    await runScheduled();
    expect((await lastCalls())[0].status).toBe('refused');
    expect((await call('wait_for', { id })).text).toContain('locked for Mira Adler');
    expect(await t.run(async (ctx) => await ctx.db.query('agentSettings').first())).toBeNull();
  });

  test('access that closes between the yes and the run still stops it', async () => {
    const { runScheduled, as, toolId, agentOf, waitingCheck, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', email);
    const { id } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await as('lena').mutation(api.tools.update, { toolId: await toolId('rider'), status: 'paused' });
    await runScheduled();
    expect((await lastCalls())[0].status).toBe('refused');
  });

  test('saying no stops it, waiting too long expires it', async () => {
    const { t, as, agentOf, waitingCheck, lastCalls } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', email);
    const first = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: first.id, go: false, remember: false });
    expect((await call('wait_for', { id: first.id })).text).toContain('said no');
    expect((await lastCalls())[0].status).toBe('stopped');

    await call('rider_edit_rider_email', email);
    const second = await waitingCheck('mira');
    await t.mutation(internal.checks.expire, { checkId: second.id });
    await expect(
      as('mira').mutation(api.checks.decide, { checkId: second.id, go: true, remember: false }),
    ).rejects.toThrow('longer than 15 minutes');
    expect((await lastCalls())[0].status).toBe('expired');
  });

  test('"do not ask again" works for normal changes, never when the owner always wants a check', async () => {
    const { as, toolId, actionId, agentOf, waitingCheck } = await newCompanyWithAgents();
    const mira = await agentOf('mira');
    await mira.call('rider_edit_rider_email', email);
    await as('mira').mutation(api.checks.decide, {
      checkId: (await waitingCheck('mira')).id,
      go: true,
      remember: true,
    });
    expect((await mira.call('rider_edit_rider_email', { ...email, email: 'b@new.example' })).text).toContain(
      'is now b@new.example',
    );

    const selin = await agentOf('selin');
    await selin.call('billing_create_refund', refund);
    const check = await waitingCheck('selin');
    expect(check).toMatchObject({ canRemember: false, confirmLabel: 'Refund €14.20 to Jule Peters' });
    await expect(
      as('selin').mutation(api.checks.decide, { checkId: check.id, go: true, remember: true }),
    ).rejects.toThrow('every time');
    await as('selin').mutation(api.agentSettings.set, {
      toolId: await toolId('billing'),
      action: 'create_refund',
      choice: 'ask',
    });
    await as('selin').mutation(api.tools.updateAction, {
      actionId: await actionId('billing', 'find_payment'),
      check: 'always',
    });
    expect((await selin.call('billing_find_payment', { ride: '88213' })).text).toContain('needs an OK');
  });

  test('"go ahead" for a look up ends when the owner turns it into a change', async () => {
    const { as, agentOf, toolId, actionId } = await newCompanyWithAgents();
    const mira = await agentOf('mira');
    await as('mira').mutation(api.agentSettings.set, {
      toolId: await toolId('rider'),
      action: 'find_ride',
      choice: 'run',
    });
    await as('lena').mutation(api.tools.updateAction, {
      actionId: await actionId('rider', 'find_ride'),
      level: 'change',
    });
    expect((await mira.call('rider_find_ride', { ride: '88213' })).text).toContain('needs an OK');
  });

  test('an action for people only stays closed to agents, whatever the person chooses', async () => {
    const { as, toolId, actionId, agentOf } = await newCompanyWithAgents();
    const findPayment = { actionId: await actionId('billing', 'find_payment'), check: 'people' as const };
    await as('selin').mutation(api.tools.updateAction, findPayment);
    const billing = await toolId('billing');
    await expect(
      as('selin').mutation(api.agentSettings.set, { toolId: billing, action: 'find_payment', choice: 'run' }),
    ).rejects.toThrow('for people only');
    const selin = await agentOf('selin');
    expect((await selin.call('billing_find_payment', { ride: '88213' })).text).toContain('for people only');
  });

  test('a finished check forgets input and result', async () => {
    const { runScheduled, t, as, agentOf, waitingCheck } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', email);
    const { id } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await runScheduled();
    await t.mutation(internal.checks.forget, { checkId: id });
    const check = await t.run(async (ctx) => await ctx.db.get('checks', id));
    expect(check).toMatchObject({ status: 'done' });
    expect(check?.input ?? check?.result).toBeUndefined();
    expect((await call('wait_for', { id })).text).toContain('no longer kept');
  });
});

describe('asking for access', () => {
  test('request, approval, and the action works right away', async () => {
    const { decide, personId, agentOf, waitingRequest } = await newCompanyWithAgents();
    const { call, names } = await agentOf('mira');
    const asked = await call('request_access', { tool: 'billing', level: 'change', reason: 'Refund ride 88213' });
    const requestId = await waitingRequest();
    expect(asked.text).toContain(`https://access.rackline.example/requests/${requestId}`);
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('selin', requestId, { type: 'open', subject, level: 'look' });
    expect((await call('wait_for', { id: requestId })).text).toContain(
      'Selin Kaya opened Billing admin: look things up',
    );
    expect(await names()).toContain('billing_find_payment');
    expect((await call('run_action', { action: 'billing_find_payment', input: { ride: '88213' } })).text).toContain(
      '14.20 euros',
    );
    expect((await call('billing_create_refund', refund)).text).toContain('locked');
  });

  test('declined requests say why', async () => {
    const { decide, agentOf, waitingRequest } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    const requestId = await waitingRequest();
    await decide('selin', requestId, { type: 'decline', note: 'Send refunds to me.' });
    expect(await call('wait_for', { id: requestId })).toMatchObject({ failed: true });
    expect((await call('wait_for', { id: requestId })).text).toContain('Send refunds to me.');
  });
});

describe('what is kept', () => {
  test('secrets are hidden wherever they are, everything else stays readable', () => {
    const hidden = [
      { apiKey: 'x' },
      { nested: [{ Passwort: 'x' }] },
      { note: 'Bearer abcdefgh12345678' },
      { note: 'https://mira:pw@host.example/' },
      { note: `sk-${'a1'.repeat(12)}` },
      { note: 'IBAN and card 4111-1111-1111-1111' },
      { card: 4111111111111111 },
    ];
    for (const input of hidden) expect(keptText(input)).toMatch(/^[^:]*:(\[\{"Passwort":)?"hidden"/);
    const plain = { ride: '88213', author: 'Mira', note: 'The token machine at dock 14 is broken', amount: 14.2 };
    expect(JSON.parse(keptText(plain))).toEqual(plain);
    const long = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`note${index}`, 'a '.repeat(3000)]));
    const kept = keptText({ ride: '88213', ...long });
    expect(kept.length).toBeLessThan(2200);
    expect(JSON.parse(kept)).toMatchObject({ ride: '88213', note0: expect.stringContaining('5500 more characters') });
  });

  test('old records, checks and tickets are deleted after their time', async () => {
    const { t, as, toolId, agentOf, runScheduled } = await newCompanyWithAgents();
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', email);
    await as('mira').action(api.tickets.open, { toolId: await toolId('rider') });
    await runScheduled();
    const left = () =>
      t.run(async (ctx) => {
        const rows = [
          ctx.db.query('calls'),
          ctx.db.query('checks'),
          ctx.db.query('tickets'),
          ctx.db.query('usageSeen'),
        ];
        return (await Promise.all(rows.map((query) => query.take(100)))).map((found) => found.length);
      });
    await t.mutation(internal.cleanup.daily, {});
    expect(await left()).toEqual([55, 1, 1, 1]);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 91 * 24 * 60 * 60_000 });
    await t.mutation(internal.cleanup.daily, {});
    vi.useRealTimers();
    expect(await left()).toEqual([0, 0, 0, 0]);
  });

  test('several messages in one request are refused, so none slip past the limit', async () => {
    const { post, agentOf } = await newCompanyWithAgents();
    const { key } = await agentOf('mira');
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    expect((await post('/mcp', [ping, ping], key)).status).toBe(400);
  });
});
