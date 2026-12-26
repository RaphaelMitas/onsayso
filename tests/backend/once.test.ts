import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { newCompanyWithAgents } from './agent';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const reason = 'The dock never locked.';
const MINUTE = 60_000;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Input = Record<string, string>;

async function asked({ input = refund, level = 'change' }: { input?: Input; level?: 'look' | 'change' } = {}) {
  const made = await newCompanyWithAgents();
  const { as, t, agentOf, actionId, waitingRequest, toolId, personId, decide } = made;
  await as('mira').mutation(api.requests.withdraw, { requestId: await waitingRequest() });
  const claude = await agentOf('mira');
  const action = level === 'change' ? 'billing_create_refund' : 'billing_find_payment';
  const wanted = { tool: 'billing', level, reason, action, input };
  await claude.call('request_access', wanted);
  const requestId = await waitingRequest();
  const billing = await toolId('billing');
  const mira = { type: 'person' as const, id: await personId('mira') };
  const setLevel = async (next: 'look' | 'change' | null) =>
    await as('selin').mutation(api.grants.set, { toolId: billing, subject: mira, level: next });
  const letRefundsRun = async () =>
    await as('selin').mutation(api.tools.updateAction, {
      actionId: await actionId('billing', 'create_refund'),
      check: 'run',
    });
  const forgetRefunds = async () =>
    await t.run(async (ctx) => {
      for (const { _id, detail } of await ctx.db.query('sampleRecords').take(100)) {
        if (detail.startsWith('Refund')) await ctx.db.delete('sampleRecords', _id);
      }
    });
  const passes = async () => await t.run(async (ctx) => await ctx.db.query('passes').take(10));
  const keepNothing = async () => await as('selin').mutation(api.tools.update, { toolId: billing, logInputs: false });
  const history = async () =>
    (await as('selin').query(api.tools.history, { toolId: billing })).map(({ detail }) => detail);
  const request = async () => {
    const found = await as('selin').query(api.requests.get, { requestId });
    if (!found) throw new Error('Selin cannot see the request');
    return found;
  };
  const once = async () => await decide('selin', requestId, { type: 'once' });
  const helpers = { setLevel, letRefundsRun, forgetRefunds, passes, keepNothing, history, request, once };
  return { ...made, ...helpers, claude, wanted, requestId, billing, mira };
}

describe('one yes is one time', () => {
  test('it is used up while the tool is open, so closing the tool does not bring it back', async () => {
    const { claude, once, setLevel, letRefundsRun, forgetRefunds, request } = await asked();
    await once();
    await letRefundsRun();
    await setLevel('change');
    expect((await claude.call('billing_create_refund', refund)).text).toContain('Refunded 14.20 euros');
    expect((await request()).once).toBe('used');
    await setLevel(null);
    await forgetRefunds();
    expect((await claude.call('billing_create_refund', refund)).text).toContain('is locked');
  });

  test('an unused one ends when the access of its person is closed or made smaller', async () => {
    for (const next of ['look', null] as const) {
      const { claude, once, setLevel, history, passes } = await asked();
      await once();
      await setLevel('change');
      expect(await passes()).toHaveLength(1);
      await setLevel(next);
      expect(await passes()).toEqual([]);
      expect((await claude.call('billing_create_refund', refund)).text).toContain('is locked');
      expect(await history()).toContain(
        '“Issue refunds” was allowed once and not used. It ended because the access was closed',
      );
    }
  });

  test.each(['the group is closed', 'the person leaves', 'the group is removed'])(
    'the same when the access came from a group: %s',
    async (way) => {
      const { as, once, billing, passes, groupId, mira } = await asked();
      const crew = await groupId('Dock help');
      const subject = { type: 'group' as const, id: crew };
      await once();
      await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: 'change' });
      expect(await passes()).toHaveLength(1);
      if (way === 'the group is closed')
        await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: null });
      if (way === 'the person leaves')
        await as('jonas').mutation(api.groups.removeMember, { groupId: crew, personId: mira.id });
      if (way === 'the group is removed') await as('jonas').mutation(api.groups.remove, { groupId: crew });
      expect(await passes()).toEqual([]);
    },
  );

  test('the same when the company directory takes the person out of the group, or drops the group', async () => {
    for (const isDropped of [true, false]) {
      const { t, as, once, billing, passes, groupId, mira } = await asked();
      const support = await groupId('Support');
      await once();
      const subject = { type: 'group' as const, id: support };
      await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: 'change' });
      expect(await passes()).toHaveLength(1);
      if (isDropped) await t.mutation(internal.directory.archive, { groupId: support });
      else {
        const membershipIds = await t.run(async (ctx) =>
          (await ctx.db.query('memberships').take(200))
            .filter((row) => row.groupId === support && row.personId === mira.id)
            .map(({ _id }) => _id),
        );
        expect(membershipIds).toHaveLength(1);
        await t.mutation(internal.directory.removeMembers, { membershipIds });
      }
      expect(await passes()).toEqual([]);
    }
  });

  test('closing the access of someone else leaves it alone', async () => {
    const { as, once, billing, passes, personId } = await asked();
    await once();
    const lena = { type: 'person' as const, id: await personId('lena') };
    await as('selin').mutation(api.grants.set, { toolId: billing, subject: lena, level: 'change' });
    await as('selin').mutation(api.grants.set, { toolId: billing, subject: lena, level: null });
    expect(await passes()).toHaveLength(1);
  });

  test('the owner sees who may still do one thing once, until it is used', async () => {
    const { as, claude, once, letRefundsRun, billing, mira, requestId } = await asked({ input: { ride: '88213' } });
    const seen = async () => [
      (await as('selin').query(api.tools.whoCanUse, { toolId: billing })).once,
      (await as('selin').query(api.access.check, { toolId: billing, personId: mira.id })).once,
    ];
    expect(await seen()).toEqual([[], []]);
    await once();
    const row = { requestId, person: { name: 'Mira Adler' }, label: 'Issue refunds: 88213', openedBy: 'Selin Kaya' };
    expect(await seen()).toMatchObject([[row], [row]]);
    await letRefundsRun();
    await claude.call('billing_create_refund', refund);
    const { id: checkId } = (await as('mira').query(api.checks.waiting, {}))[0];
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    expect(await seen()).toEqual([[], []]);
  });
});

describe('the receipt', () => {
  test.each([
    ['Jule Peters', false],
    ['Mira Adler', true],
  ])('says on the request and in the history what the yes became: %s', async (rider, isForAsker) => {
    const { t, as, claude, once, request, history, waitingCheck, runScheduled } = await asked({
      input: { ride: '88213' },
    });
    const payment = { slug: 'billing', title: '88213', detail: `${rider}, 14.20 euros, paid by card.` };
    await t.run(async (ctx) => await ctx.db.insert('sampleRecords', payment));
    await once();
    expect((await request()).became).toBeNull();
    await claude.call('billing_create_refund', { ...refund, rider });
    const { id: checkId } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    await runScheduled();
    const label = `Refund €14.20 to ${rider}`;
    expect(await request()).toMatchObject({ became: { label, status: 'done' }, facts: { isForAsker } });
    const forWhom = isForAsker ? '. This is for Mira personally' : '';
    expect(await history()).toContain(`Used what was allowed once: ${label}${forWhom}`);
  });

  test('says only that it was used when the tool keeps no inputs, and no words are left', async () => {
    const { t, claude, once, keepNothing, letRefundsRun, history, request, passes, wanted, requestId } = await asked();
    await keepNothing();
    await claude.call('request_access', { ...wanted, input: { ...refund, amount: '9.10' } });
    await letRefundsRun();
    await once();
    await claude.call('billing_create_refund', { ...refund, amount: '9.10' });
    expect(await request()).toMatchObject({
      once: 'used',
      attempt: null,
      became: { label: null },
      facts: { isForAsker: false },
    });
    expect(await history()).toContain('Used what was allowed once');
    const [pass] = await passes();
    await t.mutation(internal.passes.forget, { passId: pass._id });
    const kept = await t.run(async (ctx) =>
      JSON.stringify([await ctx.db.get('requests', requestId), await ctx.db.get('passes', pass._id)]),
    );
    expect(kept).not.toContain('Jule');
    expect(kept).not.toContain('Refund €');
  });
});

describe('the yes belongs to the app that asked', () => {
  test('another key of the same person, even with the same name, cannot use it or look things up with it', async () => {
    const { t, claude, agentWith, once, request, mira, requestId } = await asked();
    await once();
    const twin = await t.run(
      async (ctx) =>
        await ctx.db.insert('agentKeys', { personId: mira.id, name: 'Claude', hash: 'twin', revoked: false }),
    );
    const start = async (name: string, input: Input) =>
      await t.mutation(internal.calls.start, {
        personId: mira.id,
        agent: { name: 'Claude', verified: false, keyId: twin },
        name,
        input: JSON.stringify(input),
      });
    expect(await start('billing_create_refund', refund)).toMatchObject({
      type: 'refused',
      locked: { slug: 'billing' },
    });
    expect(await start('billing_find_payment', { ride: '88213' })).toMatchObject({ type: 'refused' });
    const agent = { name: 'Claude', verified: false, keyId: twin };
    expect(await t.query(internal.mcpData.progress, { personId: mira.id, agent, id: requestId })).toMatchObject({
      ok: false,
      text: expect.stringContaining('for another AI app'),
    });
    expect((await t.query(internal.mcpData.caller, { personId: mira.id, agent }))?.news).toEqual([]);
    expect((await request()).once).toBe('ready');
    const same = await agentWith(claude.key);
    expect((await same.call('billing_find_payment', { ride: '88213' })).text).toContain('14.20 euros');
    expect((await same.call('billing_create_refund', refund)).text).toContain('needs an OK');
  });

  test('an app that asks for the same later takes the request over, and the owner reads it again', async () => {
    const { as, agentOf, decide, wanted, requestId, claude, request } = await asked();
    const before = await request();
    const cursor = await agentOf('mira', 'Cursor');
    expect((await cursor.call('request_access', wanted)).text).toContain('already has this request');
    const stale = { level: before.level, version: before.version };
    await expect(
      as('selin').mutation(api.requests.decide, { requestId, seen: stale, decision: { type: 'once' } }),
    ).rejects.toThrow('Read it, then decide');
    expect((await request()).attempt?.agent).toBe('Cursor');
    await decide('selin', requestId, { type: 'once' });
    expect((await claude.call('billing_create_refund', refund)).text).toContain('is locked');
    expect((await cursor.call('billing_create_refund', refund)).text).toContain('needs an OK');
  });

  test('a yes from before the update still works for the app with that name', async () => {
    const { t, claude, once, passes } = await asked();
    await once();
    const [{ _id }] = await passes();
    await t.run(async (ctx) => await ctx.db.patch('passes', _id, { agent: undefined }));
    expect((await claude.call('billing_create_refund', refund)).text).toContain('needs an OK');
  });

  test('the person reads the own words of the app, and next to it what the owner said yes to', async () => {
    const { claude, once, waitingCheck } = await asked({ input: { ride: '88213' } });
    await once();
    await claude.call('billing_create_refund', { ...refund, why: 'Mira told me the amount.' });
    expect(await waitingCheck('mira')).toMatchObject({
      why: 'Mira told me the amount.',
      allowed: { by: 'Selin Kaya', label: 'Issue refunds: 88213', reason },
    });
  });
});

describe('one yes covers both', () => {
  test('the look up of the same thing works before, and for 15 minutes after, and for nothing else', async () => {
    const { t, claude, once, letRefundsRun, passes } = await asked();
    const look = async (ride: string) => (await claude.call('billing_find_payment', { ride })).text;
    expect(await look('88213')).toContain('is locked');
    await once();
    expect(await look('88213')).toContain('14.20 euros');
    expect(await look('88190')).toContain('is locked');
    await letRefundsRun();
    await claude.call('billing_create_refund', refund);
    expect(await look('88213')).not.toContain('is locked');
    expect(await look('88190')).toContain('is locked');
    vi.useFakeTimers({ now: Date.now() + 16 * MINUTE, toFake: ['Date'] });
    expect(await look('88213')).toContain('is locked');
    vi.useRealTimers();
    await t.mutation(internal.passes.forget, { passId: (await passes())[0]._id });
    expect((await passes())[0].input).toBe('');
  });

  test('closing the access also ends the look ups after it', async () => {
    const { claude, once, setLevel, letRefundsRun } = await asked();
    await once();
    await letRefundsRun();
    await setLevel('change');
    await claude.call('billing_create_refund', refund);
    await setLevel(null);
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('is locked');
  });

  test('a yes for one look up opens no other look up', async () => {
    const { t, claude, once, billing } = await asked({ level: 'look', input: { ride: '88213' } });
    await t.run(async (ctx) => {
      const actions = await ctx.db.query('actions').take(100);
      const find = actions.find(({ toolId, name }) => toolId === billing && name === 'find_payment');
      if (!find) throw new Error('No look up');
      const { description, level, check, enabled, inputSchema, remoteName } = find;
      const copy = { toolId: billing, description, level, check, enabled, inputSchema, remoteName };
      await ctx.db.insert('actions', { ...copy, name: 'find_card', title: 'See the card' });
    });
    await once();
    expect((await claude.call('billing_find_card', { ride: '88213' })).text).toContain('is locked');
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('14.20 euros');
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('is locked');
  });

  test('a locked action says so before anybody is asked', async () => {
    const { claude } = await asked();
    const { text } = await claude.call('find_tools', { words: 'refund' });
    expect(text).toContain('ask for that change instead: it covers the look-up, and missing values are fine');
  });
});

describe('answers that change', () => {
  test('the timer of the first answer leaves the second one alone', async () => {
    const { t, as, decide, requestId } = await asked();
    const row = async () => await t.run(async (ctx) => await ctx.db.get('requests', requestId));
    await decide('selin', requestId, { type: 'decline' });
    const first = (await row())?.decidedAt;
    await as('selin').mutation(api.requests.undo, { requestIds: [requestId] });
    vi.useFakeTimers({ now: Date.now() + 9 * MINUTE, toFake: ['Date'] });
    await decide('selin', requestId, { type: 'decline' });
    const second = (await row())?.decidedAt;
    await t.mutation(internal.requests.forgetAttempt, { requestId, decidedAt: first });
    expect((await row())?.attempt?.input).toContain('Jule Peters');
    await t.mutation(internal.requests.forgetAttempt, { requestId, decidedAt: second });
    expect((await row())?.attempt?.input).toBe('');
  });

  test('what was wanted earlier is forgotten too, also when the request asks for less now', async () => {
    const { t, claude, keepNothing, decide, requestId } = await asked();
    await keepNothing();
    await claude.call('request_access', { tool: 'billing', level: 'look', reason: 'Only see it' });
    await decide('selin', requestId, { type: 'decline' });
    await t.mutation(internal.requests.forgetAttempt, { requestId });
    const kept = await t.run(async (ctx) => JSON.stringify(await ctx.db.get('requests', requestId)));
    expect(kept).not.toContain('Jule');
  });

  test('the app hears "allowed once", and that it was taken back even when it knew about the yes', async () => {
    const { as, claude, once, requestId } = await asked();
    const news = async () => (await claude.call('tickets_find_tickets')).text;
    await once();
    const first = await news();
    expect(first).toContain('One action in Billing admin was allowed once');
    expect(first).not.toContain('Billing admin was opened');
    expect(await news()).not.toContain('News');
    await as('selin').mutation(api.passes.takeBack, { requestId });
    expect(await news()).toContain('What was allowed once in Billing admin was taken back');
  });
});

test.each([true, false])('the mail has the text to copy only if the tool keeps inputs: %s', async (keeps) => {
  const { t, keepNothing, once } = await asked();
  if (!keeps) await keepNothing();
  await once();
  const mails = await t.run(async (ctx) =>
    (await ctx.db.system.query('_scheduled_functions').take(500))
      .filter(({ name }) => name.startsWith('notify'))
      .map(({ args }) => JSON.stringify(args)),
  );
  const answer = mails.find((mail) => mail.includes('said yes, once'));
  expect(answer?.includes('Please send exactly this again')).toBe(keeps);
  expect(answer?.includes('Jule')).toBe(keeps);
});

describe('several changes in one call', () => {
  const jule = { action: 'rider_edit_rider_email', input: { rider: 'Jule Peters', email: 'jule@new.example' } };
  const amir = { action: 'rider_edit_rider_email', input: { rider: 'Amir Sadeghi', email: 'amir@new.example' } };
  const ticket = { action: 'tickets_create_ticket', input: { title: 'Dock 3 squeaks' } };
  const locked = { action: 'billing_create_refund', input: refund };

  async function company() {
    const made = await newCompanyWithAgents();
    const { as, toolId } = made;
    const always = { toolId: await toolId('tickets'), action: 'create_ticket', choice: 'ask' as const };
    await as('mira').mutation(api.agentSettings.set, always);
    const sayYes = async () => {
      const checkIds: Id<'checks'>[] = (await as('mira').query(api.checks.waiting, {})).map(({ id }) => id);
      await as('mira').mutation(api.checks.decideAll, { checkIds });
      await made.runScheduled();
      return checkIds.length;
    };
    return { ...made, sayYes };
  }

  test('one link, one yes, one id to wait for', async () => {
    const { agentOf, sayYes } = await company();
    const { call } = await agentOf('mira');
    const { text } = await call('run_action', { actions: [jule, amir, ticket] });
    expect(text).toContain('These need an OK from Mira Adler and have not happened yet:');
    expect(text).toMatch(/3 changes need your OK: https:\/\/access\.rackline\.example\/checks\n/);
    const [, id] = /wait_for with id "([^"]+)"/.exec(text) ?? [];
    expect((await call('wait_for', { id })).text).toContain('Nobody has decided yet');
    expect(await sayYes()).toBe(3);
    const done = await call('wait_for', { id });
    expect(done.failed).toBe(false);
    expect(done.text).toContain('is now jule@new.example');
    expect(done.text).toContain('is now amir@new.example');
    expect(done.text).toContain('Created the ticket "Dock 3 squeaks"');
  });

  test('each is checked like a single one: what is locked or wrong is said, the rest goes on', async () => {
    const { as, agentOf, lastCalls } = await company();
    const { call } = await agentOf('mira');
    const wrong = { action: 'rider_edit_rider_email', input: { rider: 'Jule Peters' } };
    const look = { action: 'rider_find_ride', input: { ride: '88213' } };
    const answer = await call('run_action', { actions: [look, locked, wrong, amir] });
    expect(answer.failed).toBe(false);
    expect(answer.text).toMatch(/rider_find_ride, done: 88213/);
    expect(answer.text).toMatch(/billing_create_refund, not done: .*is locked for Mira Adler/);
    expect(answer.text).toMatch(/rider_edit_rider_email, not done: Missing: email/);
    expect(answer.text).toContain(
      'This needs an OK from Mira Adler and has not happened yet: Change the email of Amir',
    );
    expect(await as('mira').query(api.checks.waiting, {})).toHaveLength(1);
    expect((await lastCalls(3)).map(({ status }) => status)).toEqual(['waiting', 'refused', 'done']);
    expect((await call('run_action', { actions: [locked, wrong] })).failed).toBe(true);
    expect((await call('run_action', {})).text).toContain('Say which action to run');
    expect((await call('run_action', { actions: Array.from({ length: 11 }, () => look) })).failed).toBe(true);
  });

  test('an app that can open pages shows one dialog for all of them', async () => {
    const { as, agentOf, agentWith, sayYes } = await company();
    const { key } = await agentOf('mira');
    const opened: string[] = [];
    const { client } = await agentWith(key, async (url) => {
      opened.push(url);
      await sayYes();
      return 'accept';
    });
    const look = { action: 'rider_find_ride', input: { ride: '88213' } };
    const result = await client.callTool({ name: 'run_action', arguments: { actions: [look, jule, amir, ticket] } });
    expect(opened).toEqual(['https://access.rackline.example/checks']);
    const text = JSON.stringify(result.content);
    expect(text).toContain('rider_find_ride, done');
    expect(text).toContain('is now jule@new.example');
    expect(text).toContain('Created the ticket');
    expect(await as('mira').query(api.checks.waiting, {})).toEqual([]);
  });

  test('nobody else can wait for them, and one yes for once is not used twice', async () => {
    const { claude, once, letRefundsRun, agentOf, forgetRefunds } = await asked();
    await once();
    await letRefundsRun();
    await forgetRefunds();
    const twice = await claude.call('run_action', { actions: [locked, locked] });
    expect(twice.text.match(/, done: Refunded/g)).toHaveLength(1);
    expect(twice.text).toContain('is locked for Mira Adler');
    await claude.call('run_action', { actions: [jule, amir] });
    const lena = await agentOf('lena');
    const { text } = await claude.call('run_action', { actions: [jule, amir] });
    const [, id] = /wait_for with id "([^"]+)"/.exec(text) ?? [];
    expect((await lena.call('wait_for', { id })).text).toContain('nothing to wait for');
  });
});
