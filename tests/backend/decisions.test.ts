import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { newCompanyWithAgents } from './agent';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function company(options?: Parameters<typeof newCompanyWithAgents>[0]) {
  const made = await newCompanyWithAgents(options);
  const { as, toolId, waitingRequest } = made;
  await as('mira').mutation(api.requests.withdraw, { requestId: await waitingRequest() });
  const ask = async (key: string, level: 'look' | 'change', reason: string, slug = 'billing') =>
    await as(key).mutation(api.requests.make, { toolId: await toolId(slug), level, reason });
  const get = async (key: string, requestId: Id<'requests'>) => {
    const request = await as(key).query(api.requests.get, { requestId });
    if (!request) throw new Error(`${key} cannot see this request`);
    return request;
  };
  return { ...made, ask, get };
}

function requestIn(text: string) {
  const [, id] = /requests\/(\w+)/.exec(text) ?? [];
  return id;
}

async function triedRefund() {
  const made = await company();
  const { as, agentOf } = made;
  const claude = await agentOf('mira');
  const refused = await claude.call('billing_create_refund', refund);
  expect(refused.text).toContain('action "billing_create_refund", the same input');
  const asking = { tool: 'billing', level: 'look', reason: 'Refund ride 88213, the dock never locked.' };
  const tried = { ...asking, action: 'billing_create_refund', input: refund };
  const asked = await claude.call('request_access', tried);
  const [{ id: requestId }] = (await as('selin').query(api.requests.inbox, {})).yours;
  expect(asked.text).toContain(requestId);
  return { ...made, claude, requestId, asking, tried };
}

describe('a request that changes', () => {
  test('nobody decides about something they have not read', async () => {
    const { as, ask, get, decide, levelOf, personId } = await company();
    const requestId = await ask('mira', 'look', 'Check ride 88213');
    const read = await get('selin', requestId);
    await ask('mira', 'change', 'Refund ride 88213, 14.20 euros');
    const subject = { type: 'person' as const, id: await personId('mira') };
    const open = { type: 'open' as const, subject, level: 'look' as const };
    const stale = { requestId, seen: { level: read.level, version: read.version }, decision: open };
    await expect(as('selin').mutation(api.requests.decide, stale)).rejects.toThrow(
      'Mira Adler now also wants to look up and change things',
    );
    expect(await levelOf('mira', 'billing')).toBeNull();
    const now = await get('selin', requestId);
    expect(now).toMatchObject({ level: 'change', reason: 'Refund ride 88213, 14.20 euros' });
    expect(now.reasons.map(({ reason }) => reason)).toEqual(['Refund ride 88213, 14.20 euros', 'Check ride 88213']);
    await decide('selin', requestId, open);
    expect(await levelOf('mira', 'billing')).toBe('look');
  });

  test('a second reason is kept and logged, and repeating it is nothing new', async () => {
    const { as, ask, get, toolId } = await company();
    const requestId = await ask('mira', 'change', 'Refund ride 88213');
    for (const reason of ['The dock never locked', 'The dock never locked', 'Jule wrote again']) {
      expect(await ask('mira', 'change', reason)).toBe(requestId);
    }
    expect((await get('selin', requestId)).reasons).toHaveLength(3);
    const events = await as('selin').query(api.tools.history, { toolId: await toolId('billing') });
    expect(events.filter(({ detail }) => detail === 'Mira Adler added to the reason')).toHaveLength(2);
  });

  test('asking for less makes the request smaller and drops what no longer fits', async () => {
    const { as, claude, requestId, get } = await triedRefund();
    const smaller = { tool: 'billing', level: 'look', reason: 'Only see what was paid' };
    expect((await claude.call('request_access', smaller)).text).toContain('It now asks only to look things up');
    expect(await get('selin', requestId)).toMatchObject({ level: 'look', attempt: null, version: 1 });
    expect((await as('selin').query(api.requests.inbox, {})).yours).toMatchObject([
      { level: 'look', titles: ['Look up payments'], wantedTo: null },
    ]);
  });

  test('an answer typed in the browser keeps the AI app on the request, and does not sign for it', async () => {
    const { as, ask, claude, get, requestId, decide } = await triedRefund();
    await as('selin').mutation(api.requests.askBack, { requestId, text: 'Which ride?' });
    await ask('mira', 'change', 'Ride 88213');
    const request = await get('selin', requestId);
    expect(request.agent).toBe('Claude');
    expect(request.reasons.map(({ agent }) => agent)).toEqual([null, 'Claude']);
    await decide('selin', requestId, { type: 'decline' });
    expect((await claude.call('find_tools', { words: 'refund' })).text).toContain('News since your last call');
  });

  test('the agent is told what really happened', async () => {
    const { agentOf } = await company();
    const { call } = await agentOf('mira');
    const ask = async (level: string, reason: string) =>
      (await call('request_access', { tool: 'billing', level, reason })).text;
    expect(await ask('look', 'Check ride 88213')).toContain('Asked Selin Kaya to open Billing admin: look things up.');
    expect(await ask('look', 'Check ride 88213')).toContain('Nothing new was sent.');
    expect(await ask('look', 'The dock never locked')).toContain('Your new reason was added');
    expect(await ask('change', 'Refund ride 88213')).toContain('It now also asks to look up and change things');
  });
});

test('the owner sees earlier answers, colleagues and who is in a group', async () => {
  const { ask, get, decide, personId, as, toolId, groupId } = await company();
  await decide('selin', await ask('mira', 'change', 'Refund'), { type: 'decline', note: 'Send it to me.' });
  const lena = { type: 'person' as const, id: await personId('lena') };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject: lena, level: 'change' });
  const request = await get('selin', await ask('mira', 'change', 'Refund again'));
  expect(request.facts).toMatchObject({
    before: { status: 'declined', by: 'Selin Kaya', note: 'Send it to me.' },
    team: { name: 'Support', others: 2, have: 1 },
  });
  expect(request.checks).toEqual([{ title: 'Issue refunds', check: 'always' }]);
  const crew = request.groups.find(({ name }) => name === 'Dock help');
  expect(crew?.members).toContainEqual({ name: 'Omar Nasser', team: 'Hardware' });
  expect(crew?.subject).toEqual({ type: 'group', id: await groupId('Dock help') });
  const own = await get('mira', request.id);
  expect(own.facts).toBeNull();
  expect(own.groups.every(({ members }) => members.length === 0)).toBe(true);
});

describe('only this once', () => {
  test('the owner sees exactly what the agent tried, and the level fits it', async () => {
    const { get, requestId } = await triedRefund();
    expect(await get('selin', requestId)).toMatchObject({
      level: 'change',
      attempt: { label: 'Refund €14.20 to Jule Peters', canOnce: true, needsOk: true },
    });
  });

  test('one yes is one action with exactly these inputs', async () => {
    const { as, decide, get, claude, requestId, levelOf, waitingCheck, runScheduled } = await triedRefund();
    await decide('selin', requestId, { type: 'once' });
    expect((await claude.call('wait_for', { id: requestId })).text).toContain(
      'Selin Kaya allowed exactly this, once: Refund €14.20 to Jule Peters. Now call run_action with action "billing_create_refund" and exactly this input',
    );
    expect(await levelOf('mira', 'billing')).toBeNull();
    expect((await claude.call('billing_find_payment', { ride: '88190' })).failed).toBe(true);
    expect((await claude.call('billing_create_refund', { ...refund, amount: '1420' })).text).toContain('is locked');

    const reordered = { amount: refund.amount, rider: refund.rider, ride: refund.ride };
    const paused = await claude.call('run_action', { action: 'billing_create_refund', input: reordered });
    expect(paused.text).toContain('needs an OK from Mira Adler');
    expect((await get('selin', requestId)).once).toBe('ready');
    expect(await as('mira').query(api.requests.news, {})).toMatchObject([{ id: requestId, once: 'ready' }]);
    const { id: checkId } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    await runScheduled();
    expect(await as('mira').query(api.requests.news, {})).toEqual([]);
    expect((await claude.call('wait_for', { id: checkId })).text).toContain('Refunded 14.20 euros');
    expect((await get('selin', requestId)).once).toBe('used');
    expect((await claude.call('billing_create_refund', refund)).text).toContain('is locked');
    await expect(as('selin').mutation(api.requests.undo, { requestIds: [requestId] })).rejects.toThrow('already used');
  });

  test('it does not open the browser and works for nobody else', async () => {
    const { as, decide, agentOf, requestId, toolId } = await triedRefund();
    await decide('selin', requestId, { type: 'once' });
    await expect(as('mira').action(api.tickets.open, { toolId: await toolId('billing') })).rejects.toThrow('not open');
    const lena = await agentOf('lena');
    expect((await lena.call('billing_create_refund', refund)).text).toContain('is locked');
  });

  test('it can be taken back before the person says yes', async () => {
    const { as, decide, claude, requestId, waitingCheck, lastCalls } = await triedRefund();
    await decide('selin', requestId, { type: 'once' });
    await claude.call('billing_create_refund', refund);
    const { id: checkId } = await waitingCheck('mira');
    await expect(as('mira').mutation(api.passes.takeBack, { requestId })).rejects.toThrow('Only the owner');
    await as('selin').mutation(api.passes.takeBack, { requestId });
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    expect((await lastCalls())[0].status).toBe('refused');
    expect((await claude.call('wait_for', { id: requestId })).text).toContain('it was taken back before');
  });

  test('what is not known yet can be left out, looked up for that one thing, and the person always confirms it', async () => {
    const { t, as, agentOf, decide, get, actionId, waitingCheck, runScheduled } = await company();
    const refunds = await actionId('billing', 'create_refund');
    await as('selin').mutation(api.tools.updateAction, { actionId: refunds, check: 'run' });
    const claude = await agentOf('mira');
    const reason = 'The dock never locked.';
    const asked = await claude.call('request_access', {
      tool: 'billing',
      level: 'change',
      reason,
      action: 'billing_create_refund',
      input: { ride: '88213' },
    });
    expect(asked.text).toContain('Not known yet: rider (Name of the rider), amount');
    const requestId = (await as('selin').query(api.requests.inbox, {})).yours[0].id;
    expect((await get('selin', requestId)).attempt).toEqual({
      agent: 'Claude',
      before: null,
      label: 'Issue refunds: 88213',
      facts: [
        { label: 'Ride', value: '88213' },
        { label: 'Rider', value: 'not known yet' },
        { label: 'Amount', value: 'not known yet' },
      ],
      missing: ['rider', 'amount'],
      needsOk: true,
      canOnce: true,
    });
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('is locked');
    await decide('selin', requestId, { type: 'once' });
    await claude.call('wait_for', { id: requestId });
    expect((await claude.call('wait_for', { id: requestId })).text).toContain('for example with billing_find_payment');
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('14.20 euros');
    expect((await claude.call('billing_find_payment', { ride: '88190' })).text).toContain('is locked');
    expect((await claude.call('billing_create_refund', { ...refund, ride: '88190' })).text).toContain('is locked');
    expect((await claude.call('billing_create_refund', { ride: '88213' })).text).toContain('ask Mira Adler for it');
    expect((await claude.call('billing_create_refund', refund)).text).toContain('needs an OK from Mira Adler');
    const check = await waitingCheck('mira');
    expect(check).toMatchObject({
      confirmLabel: 'Refund €14.20 to Jule Peters',
      why: null,
      allowed: { by: 'Selin Kaya', label: 'Issue refunds: 88213', reason },
    });
    await as('mira').mutation(api.checks.decide, { checkId: check.id, go: true, remember: false });
    await runScheduled();
    const status = await t.run(async (ctx) => (await ctx.db.get('checks', check.id))?.status);
    expect(status).toBe('done');
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('88213:');
    vi.useFakeTimers({ now: Date.now() + 16 * MINUTE, toFake: ['Date'] });
    expect((await claude.call('billing_find_payment', { ride: '88213' })).text).toContain('is locked');
  });

  test('a request that names nothing can be sent, but not allowed once', async () => {
    const { as, agentOf, get } = await company();
    const claude = await agentOf('mira');
    const asking = { tool: 'billing', level: 'change', reason: 'A refund', action: 'billing_create_refund' };
    expect((await claude.call('request_access', asking)).failed).toBe(false);
    const requestId = (await as('selin').query(api.requests.inbox, {})).yours[0].id;
    expect((await get('selin', requestId)).attempt).toMatchObject({ label: 'Issue refunds', canOnce: false });
  });

  test('a very long input can be read by the owner, without its secrets', async () => {
    const { as, agentOf, get } = await company();
    const claude = await agentOf('mira');
    const rider = `Jule Peters ${'and more '.repeat(600)}`;
    const input = { ride: 'password: hunter2', rider, amount: '14.20' };
    const asking = { tool: 'billing', level: 'change', reason: 'A refund', action: 'billing_create_refund', input };
    expect((await claude.call('request_access', asking)).failed).toBe(false);
    const requestId = (await as('selin').query(api.requests.inbox, {})).yours[0].id;
    const { attempt } = await get('selin', requestId);
    expect(attempt?.facts).toMatchObject([
      { value: 'hidden' },
      { value: expect.stringMatching(/^Jule Peters and more .*… \(\d+ more characters\)$/) },
      { value: '14.20' },
    ]);
  });

  test('an action the owner keeps for people stays closed to agents', async () => {
    const { as, decide, get, requestId, actionId } = await triedRefund();
    const refunds = await actionId('billing', 'create_refund');
    await as('selin').mutation(api.tools.updateAction, { actionId: refunds, check: 'people' });
    expect((await get('selin', requestId)).attempt?.canOnce).toBe(false);
    await expect(decide('selin', requestId, { type: 'once' })).rejects.toThrow('no exact action');
  });

  test('an office tool accepts the one action all the way through', async () => {
    const { as, t, decide, agentOf, toolId, waitingCheck, personId } = await company();
    const mira = await personId('mira');
    await t.run(async (ctx) => {
      const crew = await ctx.db.query('grants').withIndex('by_subject').take(50);
      for (const { _id, subject } of crew) {
        if (subject.type === 'group') await ctx.db.delete('grants', _id);
      }
    });
    const claude = await agentOf('mira');
    const restart = {
      tool: 'dock',
      level: 'change',
      reason: 'Dock 14',
      action: 'dock_restart_dock',
      input: { dock: '14' },
    };
    const requestId = requestIn((await claude.call('request_access', restart)).text);
    const [request] = (await as('tomasz').query(api.requests.inbox, {})).yours;
    expect(request.id).toBe(requestId);
    await decide('tomasz', request.id, { type: 'once' });
    await claude.call('dock_restart_dock', { dock: '14' });
    const { id: checkId } = await waitingCheck('mira');
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    const callId = await t.run(async (ctx) => (await ctx.db.get('checks', checkId))?.callId);
    if (!callId) throw new Error('No call');
    expect(await t.mutation(internal.calls.beginApproved, { callId })).toMatchObject({ slug: 'dock', personId: mira });
    expect(await toolId('dock')).toBeDefined();
  });

  test('it is not given on a paused tool or to a paused person', async () => {
    const { as, decide, requestId, toolId, personId } = await triedRefund();
    const status = async (next: 'paused' | 'active') =>
      await as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), status: next });
    await status('paused');
    await expect(decide('selin', requestId, { type: 'once' })).rejects.toThrow('Turn this tool on first');
    await status('active');
    await as('jonas').mutation(api.people.update, { personId: await personId('mira'), status: 'suspended' });
    await expect(decide('selin', requestId, { type: 'once' })).rejects.toThrow('no longer active');
  });

  test.each([true, false])('the record names what was asked and allowed, if the tool keeps it: %s', async (keeps) => {
    const { as, t, decide, get, claude, tried, requestId, toolId } = await triedRefund();
    const billing = await toolId('billing');
    await as('selin').mutation(api.tools.update, { toolId: billing, logInputs: keeps });
    await claude.call('request_access', { ...tried, input: { ...refund, amount: '1420' } });
    expect((await get('selin', requestId)).attempt).toMatchObject({
      label: 'Refund €1420 to Jule Peters',
      before: 'Refund €14.20 to Jule Peters',
    });
    await decide('selin', requestId, { type: 'once' });
    const said = (await as('selin').query(api.tools.history, { toolId: billing })).map(({ detail }) => detail);
    const changed = 'Mira Adler now asks for: Refund €1420 to Jule Peters. Before: Refund €14.20 to Jule Peters';
    expect(said.includes(changed)).toBe(keeps);
    expect(said.includes('Allowed once for Mira Adler: Refund €1420 to Jule Peters')).toBe(keeps);
    expect(said.includes('Allowed once for Mira Adler: Issue refunds')).toBe(!keeps);
    await t.mutation(internal.requests.forgetAttempt, { requestId });
    const kept = await t.run(async (ctx) => JSON.stringify(await ctx.db.get('requests', requestId)));
    expect(kept.includes('Refund €14')).toBe(keeps);
  });

  test('its words stay after the attempt was forgotten', async () => {
    const { as, t, decide, get, claude, requestId, toolId } = await triedRefund();
    await as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), logInputs: false });
    await decide('selin', requestId, { type: 'once' });
    await t.mutation(internal.requests.forgetAttempt, { requestId });
    const { text } = await claude.call('wait_for', { id: requestId });
    expect(text).toContain('once: Refund €14.20 to Jule Peters.');
    expect(text).toContain('run_action with action "billing_create_refund"');
    expect(await get('mira', requestId)).toMatchObject({
      goOn: 'Please send exactly this again, it is allowed once: Refund €14.20 to Jule Peters.',
      attempt: { label: 'Refund €14.20 to Jule Peters' },
    });
  });

  test('is suggested when the person never had this level before', async () => {
    const { as, decide, get, claude, tried, requestId, personId, toolId } = await triedRefund();
    expect((await get('selin', requestId)).facts?.startsOnce).toBe(true);
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('selin', requestId, { type: 'open', subject, level: 'change' });
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: null });
    const again = requestIn((await claude.call('request_access', { ...tried, reason: 'Once more' })).text);
    const [{ id }] = (await as('selin').query(api.requests.inbox, {})).yours;
    expect(id).toBe(again);
    expect((await get('selin', id)).facts?.startsOnce).toBe(false);
  });

  test('what was sent is forgotten after the time to undo', async () => {
    const { t, decide, requestId } = await triedRefund();
    await decide('selin', requestId, { type: 'decline' });
    await t.mutation(internal.requests.forgetAttempt, { requestId });
    const kept = await t.run(async (ctx) => (await ctx.db.get('requests', requestId))?.attempt);
    expect(kept).toMatchObject({ input: '', label: 'Refund €14.20 to Jule Peters' });
  });
});

describe('asking what for', () => {
  test('the request stays open, waits for the person, and the agent can answer', async () => {
    const { as, decide, get, claude, requestId, asking, personId } = await triedRefund();
    await as('selin').mutation(api.requests.askBack, { requestId, text: 'Which ride?' });
    const { yours, asked } = await as('selin').query(api.requests.inbox, {});
    expect(yours).toHaveLength(0);
    expect(asked).toMatchObject([{ id: requestId, question: 'Which ride?' }]);
    expect((await as('mira').query(api.requests.counts, {})).yours).toBe(1);
    expect((await as('mira').query(api.tools.get, { slug: 'billing' }))?.request?.hasQuestion).toBe(true);
    expect(await as('mira').query(api.requests.news, {})).toMatchObject([
      { question: 'Which ride?', askedBy: 'Selin Kaya' },
    ]);
    expect((await claude.call('wait_for', { id: requestId })).text).toContain('Selin Kaya asks first: "Which ride?"');
    expect((await claude.call('request_access', asking)).text).toContain('asked: “Which ride?”');
    const answered = await claude.call('request_access', { ...asking, reason: 'Ride 88213' });
    expect(answered.text).toContain('Your answer was sent to Selin Kaya');
    expect((await as('selin').query(api.requests.inbox, {})).yours).toMatchObject([{ reason: 'Ride 88213' }]);
    expect((await get('selin', requestId)).question?.isOpen).toBe(false);
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('selin', requestId, { type: 'open', subject, level: 'change' });
  });

  test('only someone who can decide asks', async () => {
    const { as, requestId } = await triedRefund();
    await expect(as('mira').mutation(api.requests.askBack, { requestId, text: 'Why?' })).rejects.toThrow('Only the');
    await expect(as('tomasz').mutation(api.requests.askBack, { requestId, text: 'Why?' })).rejects.toThrow('Only the');
  });
});

describe('undo', () => {
  test('puts back the request, the access and everyone the same yes let in', async () => {
    const { as, ask, get, decide, levelOf, groupId, personId } = await company();
    const mira = await ask('mira', 'change', 'Refund ride 88213');
    const lena = await ask('lena', 'change', 'Refund ride 88190');
    const crew = { type: 'group' as const, id: await groupId('Dock help') };
    await decide('selin', mira, { type: 'open', subject: crew, level: 'change' });
    expect((await get('lena', lena)).status).toBe('approved');
    await expect(as('jonas').mutation(api.requests.undo, { requestIds: [mira] })).rejects.toThrow('person who decided');
    await as('selin').mutation(api.requests.undo, { requestIds: [mira] });
    expect((await get('mira', mira)).status).toBe('waiting');
    expect((await get('lena', lena)).status).toBe('waiting');
    expect(await levelOf('omar', 'billing')).toBeNull();
    const only = { type: 'person' as const, id: await personId('mira') };
    await decide('selin', mira, { type: 'open', subject: only, level: 'change' });
    expect(await levelOf('mira', 'billing')).toBe('change');
  });

  test.each(['the owner', 'opening the tool for a group'])(
    'the AI app and the person hear the next answer, given by %s',
    async (way) => {
      const { as, decide, claude, requestId, groupId, toolId } = await triedRefund();
      const news = async () => (await claude.call('find_tools', { words: 'refund' })).text;
      await decide('selin', requestId, { type: 'decline' });
      expect(await news()).toContain('Billing admin was declined');
      await as('mira').mutation(api.requests.seen, { requestId });
      await as('selin').mutation(api.requests.undo, { requestIds: [requestId] });
      if (way === 'the owner') await decide('selin', requestId, { type: 'once' });
      else {
        const crew = { type: 'group' as const, id: await groupId('Dock help') };
        await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject: crew, level: 'change' });
      }
      const says = way === 'the owner' ? 'One action in Billing admin was allowed once' : 'Billing admin was opened';
      expect(await news()).toContain(says);
      expect(await as('mira').query(api.requests.news, {})).toHaveLength(1);
    },
  );

  test('keeps what a person had before', async () => {
    const { as, ask, decide, levelOf, personId, toolId } = await company();
    const subject = { type: 'person' as const, id: await personId('mira') };
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'look' });
    const requestId = await ask('mira', 'change', 'Refund');
    await decide('selin', requestId, { type: 'open', subject, level: 'change' });
    await as('selin').mutation(api.requests.undo, { requestIds: [requestId] });
    expect(await levelOf('mira', 'billing')).toBe('look');
  });

  test('ends after 10 minutes, and never hides a newer change', async () => {
    const { as, ask, decide, personId, toolId } = await company();
    const requestId = await ask('mira', 'change', 'Refund');
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('selin', requestId, { type: 'open', subject, level: 'change' });
    const undo = async () => await as('selin').mutation(api.requests.undo, { requestIds: [requestId] });
    vi.useFakeTimers({ now: Date.now() + 11 * MINUTE, toFake: ['Date'] });
    await expect(undo()).rejects.toThrow('more than 10 minutes');
    vi.useRealTimers();
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'look' });
    await expect(undo()).rejects.toThrow('has changed since then');
  });
});

test('undoing several puts back what still can be, and names the rest', async () => {
  const { as, ask, get, personId, toolId } = await company();
  const [mira, karla, noor] = [
    await ask('mira', 'change', 'Refund ride 88213'),
    await ask('karla', 'change', 'Refund ride 88190'),
    await ask('noor', 'change', 'Refund ride 88101'),
  ];
  const requestIds = [mira, karla, noor];
  const requests = requestIds.map((requestId) => ({ requestId, seen: { level: 'change' as const, version: 0 } }));
  await as('selin').mutation(api.requests.decideTogether, { requests, decision: { type: 'open' } });
  const close = async (key: string) => {
    const subject = { type: 'person' as const, id: await personId(key) };
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: null });
  };
  await close('karla');
  await close('noor');
  const problem = 'This has changed since then. Look at who can use Billing admin.';
  expect(await as('selin').mutation(api.requests.undo, { requestIds })).toEqual({
    undone: 1,
    problem: `Karla and Noor: ${problem}`,
  });
  expect((await get('selin', mira)).status).toBe('waiting');
  expect((await get('selin', karla)).status).toBe('approved');
  await expect(as('selin').mutation(api.requests.undo, { requestIds: [karla, noor] })).rejects.toThrow(
    `Karla and Noor: ${problem}`,
  );
});

test('undo is only offered where it works', async () => {
  const { as, ask, get, decide, personId, toolId } = await company();
  const mira = { type: 'person' as const, id: await personId('mira') };
  const billing = await toolId('billing');
  const requestId = await ask('mira', 'change', 'Refund');
  await as('selin').mutation(api.grants.set, { toolId: billing, subject: mira, level: 'change' });
  expect(await get('selin', requestId)).toMatchObject({ status: 'approved', decidedBy: 'Selin Kaya', undoUntil: null });
  await as('selin').mutation(api.grants.set, { toolId: billing, subject: mira, level: null });
  const again = await ask('mira', 'change', 'Refund, once more');
  await decide('selin', again, { type: 'decline' });
  expect((await get('selin', again)).undoUntil).toBeGreaterThan(Date.now());
  await ask('mira', 'change', 'Please');
  expect((await get('selin', again)).undoUntil).toBeNull();
});

test('undo puts back who opened it before and the request it came from', async () => {
  const { as, ask, decide, personId, toolId } = await company();
  const [mira, billing] = [await personId('mira'), await toolId('billing')];
  const subject = { type: 'person' as const, id: mira };
  await decide('jonas', await ask('mira', 'look', 'Check ride 88213'), { type: 'open', subject, level: 'look' });
  const row = async () =>
    (await as('selin').query(api.tools.whoCanUse, { toolId: billing })).rows.find(({ name }) => name === 'Mira Adler');
  const before = await row();
  expect(before).toMatchObject({ openedBy: 'Jonas Weil', asked: { reason: 'Check ride 88213' } });
  const more = await ask('mira', 'change', 'Refund ride 88213');
  await decide('selin', more, { type: 'open', subject, level: 'change' });
  expect(await row()).toMatchObject({ openedBy: 'Selin Kaya', asked: { reason: 'Refund ride 88213' } });
  await as('selin').mutation(api.requests.undo, { requestIds: [more] });
  expect(await row()).toEqual(before);
});

test('a decided request still says that it was for the person who asked, and who took it back', async () => {
  const { as, t, claude, decide, get, requestId, tried } = await triedRefund();
  await claude.call('request_access', { ...tried, input: { ...refund, rider: 'Mira Adler' } });
  await decide('selin', requestId, { type: 'once' });
  await t.mutation(internal.requests.forgetAttempt, { requestId });
  expect((await get('selin', requestId)).facts?.isForAsker).toBe(true);
  await as('jonas').mutation(api.passes.takeBack, { requestId });
  const takenBack = { by: 'Jonas Weil', at: expect.any(Number) };
  expect(await get('selin', requestId)).toMatchObject({ once: 'gone', takenBack });
  expect(await as('selin').query(api.requests.decided, {})).toMatchObject([{ isForAsker: true, takenBack }]);
  expect((await as('mira').query(api.requests.mine, {}))[0]).toMatchObject({ takenBack });
});

test('requests of a paused person wait out of sight until the person is back', async () => {
  const { as, ask, get, decide, personId, toolId } = await company();
  const [mira, billing] = [await personId('mira'), await toolId('billing')];
  const subject = { type: 'person' as const, id: mira };
  await decide('selin', await ask('mira', 'look', 'Check'), { type: 'open', subject, level: 'look' });
  const requestId = await ask('mira', 'change', 'Refund ride 88213');
  const seen = async () => ({
    count: (await as('selin').query(api.requests.counts, {})).yours,
    listed: (await as('selin').query(api.requests.inbox, {})).yours.length,
    found: (await as('selin').query(api.find.everything, { text: 'mira' })).requests.length,
  });
  expect(await seen()).toEqual({ count: 1, listed: 1, found: 1 });
  await as('jonas').mutation(api.people.update, { personId: mira, status: 'suspended' });
  expect(await seen()).toEqual({ count: 0, listed: 0, found: 0 });
  expect(await get('selin', requestId)).toMatchObject({ isPaused: true, facts: { before: { isClosed: false } } });
  await as('jonas').mutation(api.people.update, { personId: mira, status: 'active' });
  expect(await seen()).toEqual({ count: 1, listed: 1, found: 1 });
  await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: null });
  expect((await get('selin', requestId)).facts?.before?.isClosed).toBe(true);
});

test('several requests are opened together, each only for its person', async () => {
  const { as, ask, levelOf } = await company();
  await ask('mira', 'change', 'Refund ride 88213');
  await ask('karla', 'change', 'Refund ride 88190');
  const { yours } = await as('selin').query(api.requests.inbox, {});
  const chosen = yours.map(({ id, level, version }) => ({ requestId: id, seen: { level, version } }));
  await expect(
    as('tomasz').mutation(api.requests.decideTogether, { requests: chosen, decision: { type: 'open' } }),
  ).rejects.toThrow('Only the owner');
  await as('selin').mutation(api.requests.decideTogether, { requests: chosen, decision: { type: 'open' } });
  expect(await levelOf('mira', 'billing')).toBe('change');
  expect(await levelOf('karla', 'billing')).toBe('change');
  expect(await levelOf('lena', 'billing')).toBeNull();
  expect((await as('selin').query(api.requests.decided, {})).map(({ person }) => person).sort()).toEqual([
    'Karla Voss',
    'Mira Adler',
  ]);
  expect(await as('noor').query(api.requests.decided, {})).toEqual([]);
});

test('together can also mean once, or no with one note', async () => {
  const { as, ask, claude, requestId, get, decide, levelOf, agentOf } = await triedRefund();
  const karla = await agentOf('karla');
  const other = { action: 'billing_create_refund', input: { ...refund, ride: '88190' } };
  await karla.call('request_access', { tool: 'billing', level: 'change', reason: 'Charged twice', ...other });
  const chosen = async () =>
    (await as('selin').query(api.requests.inbox, {})).yours.map(({ id, level, version }) => ({
      requestId: id,
      seen: { level, version },
    }));
  const together = await chosen();
  await as('selin').mutation(api.requests.decideTogether, { requests: together, decision: { type: 'once' } });
  expect(await levelOf('mira', 'billing')).toBeNull();
  expect((await claude.call('wait_for', { id: requestId })).text).toContain('allowed exactly this, once');
  await as('selin').mutation(api.requests.undo, { requestIds: together.map((each) => each.requestId) });
  expect(await chosen()).toHaveLength(2);
  const no = { type: 'decline' as const, note: 'Ask Greta.' };
  await as('selin').mutation(api.requests.decideTogether, { requests: await chosen(), decision: no });
  for (const { requestId: id } of together) {
    expect(await get('selin', id)).toMatchObject({ status: 'declined', note: 'Ask Greta.' });
  }
  const plain = await ask('noor', 'look', 'Checking');
  await expect(decide('selin', plain, { type: 'once' })).rejects.toThrow('no exact action');
});

test('50 requests are opened, taken back and declined together within the limits of one transaction', async () => {
  const { as, t, toolId, groupId, levelOf } = await company({ transactionLimits: true });
  const [billing, crew] = [await toolId('billing'), await groupId('Dock help')];
  await t.run(async (ctx) => {
    for (let index = 0; index < 50; index += 1) {
      const key = `helper${index}`;
      const name = `Helper ${index}`;
      const person = {
        subject: key,
        name,
        email: `${key}@rackline.example`,
        status: 'active' as const,
        isAdmin: false,
      };
      const personId = await ctx.db.insert('people', person);
      await ctx.db.insert('memberships', { personId, groupId: crew });
      const ask = { personId, toolId: billing, level: 'change' as const, reason: 'Season start' };
      await ctx.db.insert('requests', { ...ask, status: 'waiting', escalated: false });
    }
  });
  const requests = (await as('selin').query(api.requests.inbox, {})).yours.map(({ id, level, version }) => ({
    requestId: id,
    seen: { level, version },
  }));
  expect(requests).toHaveLength(50);
  await as('selin').mutation(api.requests.decideTogether, { requests, decision: { type: 'open' } });
  expect(await levelOf('helper49', 'billing')).toBe('change');
  await as('selin').mutation(api.requests.undo, { requestIds: requests.map(({ requestId }) => requestId) });
  expect(await levelOf('helper49', 'billing')).toBeNull();
  await as('selin').mutation(api.requests.decideTogether, { requests, decision: { type: 'decline' } });
  expect((await as('selin').query(api.requests.counts, {})).yours).toBe(0);
});

test.each([
  ['Mira Adler', true],
  ['ADLER, Mira', true],
  ['mira@rackline.example', true],
  ['mira.adler@private.example', true],
  ['Jule Peters', false],
  ['Miranda Adler', false],
])('money for %s is for the person who asks: %s', async (rider, expected) => {
  const { as, claude, get, requestId, tried } = await triedRefund();
  await claude.call('request_access', { ...tried, input: { ...refund, rider } });
  expect((await get('selin', requestId)).facts?.isForAsker).toBe(expected);
  expect((await as('selin').query(api.requests.inbox, {})).yours[0].isForAsker).toBe(expected);
});

test('an access that was closed again is not called open', async () => {
  const { as, ask, get, decide, personId, toolId } = await company();
  const requestId = await ask('mira', 'change', 'Refund');
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', requestId, { type: 'open', subject, level: 'change' });
  expect(await get('selin', requestId)).toMatchObject({ openNow: 'change', isGrantOpen: true });
  const billing = await toolId('billing');
  const [row] = (await as('selin').query(api.tools.whoCanUse, { toolId: billing })).rows.filter(
    ({ name }) => name === 'Mira Adler',
  );
  expect(row.asked).toEqual({ requestId, person: 'Mira Adler', reason: 'Refund' });
  await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: null });
  expect(await get('selin', requestId)).toMatchObject({ openNow: null, isGrantOpen: false });
  expect((await get('mira', requestId)).openNow).toBeNull();
});

test('every page names the same person who decides', async () => {
  const { as, ask, get, personId } = await company();
  const greta = { decider: { name: 'Greta Lind', standsInFor: 'Selin Kaya' }, admins: ['Jonas Weil'] };
  await as('selin').mutation(api.standIns.set, { personId: await personId('greta'), until: Date.now() + DAY });
  const seen = async (key: string) => {
    const home = (await as(key).query(api.tools.home, {})).find(({ slug }) => slug === 'billing');
    return [home?.deciders, (await as(key).query(api.tools.get, { slug: 'billing' }))?.deciders];
  };
  expect(await seen('mira')).toEqual([greta, greta]);
  const requestId = await ask('mira', 'look', 'Checking');
  expect(await get('mira', requestId)).toMatchObject(greta);
  expect(await as('mira').query(api.requests.mine, {})).toMatchObject([greta, {}]);
  await as('jonas').mutation(api.people.update, { personId: await personId('selin'), status: 'suspended' });
  const admins = { decider: null, admins: ['Jonas Weil'] };
  expect(await seen('mira')).toEqual([admins, admins]);
  expect((await as('jonas').query(api.requests.inbox, {})).yours).toMatchObject([{ id: requestId, escalated: true }]);
});

test('the person who asked is told once, on any page', async () => {
  const { as, ask, decide } = await company();
  const requestId = await ask('mira', 'change', 'Refund');
  expect(await as('mira').query(api.requests.news, {})).toEqual([]);
  await decide('selin', requestId, { type: 'decline', note: 'Ask Greta.' });
  expect(await as('mira').query(api.requests.news, {})).toMatchObject([{ id: requestId, note: 'Ask Greta.' }]);
  await as('selin').mutation(api.requests.seen, { requestId });
  expect(await as('mira').query(api.requests.news, {})).toHaveLength(1);
  await as('mira').mutation(api.requests.seen, { requestId });
  expect(await as('mira').query(api.requests.news, {})).toEqual([]);
});

test('news about an opened tool is over once the tool is used', async () => {
  const { as, ask, decide, personId, toolId } = await company();
  const news = async () => await as('mira').query(api.requests.news, {});
  const subject = { type: 'person' as const, id: await personId('mira') };
  await decide('selin', await ask('mira', 'change', 'Refund'), { type: 'open', subject, level: 'change' });
  await as('mira').action(api.tickets.open, { toolId: await toolId('rider') });
  expect(await news()).toHaveLength(1);
  await as('mira').action(api.tickets.open, { toolId: await toolId('billing') });
  expect(await news()).toEqual([]);
});

describe('a stand-in', () => {
  async function away() {
    const made = await company();
    const greta = await made.personId('greta');
    const until = Date.now() + 5 * DAY;
    await made.as('selin').mutation(api.standIns.set, { personId: greta, until });
    return { ...made, greta, until };
  }

  test('decides, and it is written down as for the owner', async () => {
    const { as, ask, get, decide, personId, toolId, until } = await away();
    const requestId = await ask('mira', 'change', 'Refund');
    expect(await as('greta').query(api.standIns.mine, {})).toMatchObject({
      youDecideFor: [{ name: 'Selin Kaya', until }],
    });
    expect((await get('mira', requestId)).decider).toEqual({ name: 'Greta Lind', standsInFor: 'Selin Kaya' });
    expect((await as('greta').query(api.requests.counts, {})).yours).toBe(1);
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('greta', requestId, { type: 'open', subject, level: 'look' });
    expect(await get('mira', requestId)).toMatchObject({ decidedBy: 'Greta Lind', decidedFor: 'Selin Kaya' });
    const [latest] = await as('selin').query(api.tools.history, { toolId: await toolId('billing') });
    expect(latest).toMatchObject({
      actor: 'Greta Lind',
      detail: 'For Selin Kaya: Opened for Mira Adler: look things up',
    });
    await expect(as('greta').query(api.tools.history, { toolId: await toolId('billing') })).rejects.toThrow('Only the');
  });

  test('never decides for themselves or for the owner they stand in for', async () => {
    const { as, t, ask, personId, groupId, greta } = await away();
    const finance = await groupId('Finance');
    await t.run(async (ctx) => {
      for (const { _id, subject } of await ctx.db.query('grants').take(100)) {
        if (subject.type === 'group' && subject.id === finance) await ctx.db.delete('grants', _id);
      }
    });
    for (const [key, id] of [
      ['greta', greta],
      ['selin', await personId('selin')],
    ] as const) {
      const requestId = await ask(key, 'look', 'For me');
      const open = { type: 'open' as const, subject: { type: 'person' as const, id }, level: 'look' as const };
      const seen = { level: 'look' as const, version: 0 };
      await expect(as('greta').mutation(api.requests.decide, { requestId, seen, decision: open })).rejects.toThrow(
        'Only the',
      );
    }
    const [own] = (await as('jonas').query(api.requests.inbox, {})).yours.filter(
      ({ person }) => person === 'Selin Kaya',
    );
    expect(own.escalated).toBe(true);
  });

  test('opens only for the person who asked, never for a group and never more than asked', async () => {
    const { as, ask, get, decide, levelOf, personId } = await away();
    const requestId = await ask('mira', 'look', 'Checking');
    const own = await as('greta').mutation(api.groups.create, { name: 'Holiday helpers' });
    await as('greta').mutation(api.groups.addMember, { groupId: own, personId: await personId('mira') });
    const mira = { type: 'person' as const, id: await personId('mira') };
    const group = { type: 'group' as const, id: own };
    expect(await get('greta', requestId)).toMatchObject({ groups: [], canManage: false });
    for (const decision of [
      { type: 'open' as const, subject: group, level: 'look' as const },
      { type: 'open' as const, subject: mira, level: 'change' as const },
    ]) {
      await expect(decide('greta', requestId, decision)).rejects.toThrow('only for Mira Adler');
    }
    await as('greta').mutation(api.groups.addMember, { groupId: own, personId: await personId('noor') });
    await decide('greta', requestId, { type: 'open', subject: mira, level: 'look' });
    expect(await levelOf('mira', 'billing')).toBe('look');
    expect(await levelOf('noor', 'billing')).toBeNull();
  });

  test('the owner reads once what was decided while away', async () => {
    const { as, ask, decide, personId } = await away();
    const report = async () => await as('selin').query(api.standIns.report, {});
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('greta', await ask('mira', 'look', 'Checking'), { type: 'open', subject, level: 'look' });
    await decide('greta', await ask('noor', 'look', 'Me too'), { type: 'decline' });
    await decide('selin', await ask('karla', 'look', 'Me three'), { type: 'decline' });
    expect(await report()).toBeNull();
    await as('selin').mutation(api.standIns.clear, {});
    expect(await report()).toMatchObject({
      did: 'Greta opened 1 and declined 1',
      rows: [
        {
          words: 'Greta Lind opened Billing admin for Mira Adler until you close it: look things up. Not used yet.',
        },
        { words: 'Greta Lind declined Billing admin for Noor Haddad: look things up.' },
      ],
    });
    expect(await as('greta').query(api.standIns.report, {})).toBeNull();
    await as('selin').mutation(api.standIns.reportRead, {});
    expect(await report()).toBeNull();
  });

  test('the report says what the owner would have seen, what is for the asker personally first', async () => {
    const { as, t, decide, agentOf, personId, ask, toolId } = await away();
    const subject = { type: 'person' as const, id: await personId('mira') };
    await decide('greta', await ask('mira', 'look', 'Checking'), { type: 'open', subject, level: 'look' });
    await as('mira').action(api.tickets.open, { toolId: await toolId('billing') });
    const noor = await agentOf('noor');
    const input = { ...refund, rider: 'Noor Haddad' };
    const tried = { tool: 'billing', level: 'change', reason: 'Mine', action: 'billing_create_refund', input };
    await noor.call('request_access', tried);
    const [{ id }] = (await as('greta').query(api.requests.inbox, {})).yours;
    await decide('greta', id, { type: 'once' });
    await t.mutation(internal.requests.forgetAttempt, { requestId: id });
    await as('selin').mutation(api.standIns.clear, {});
    const rows = async () => (await as('selin').query(api.standIns.report, {}))?.rows;
    const once = 'Greta Lind allowed Noor Haddad once, in Billing admin: Refund €14.20 to Noor Haddad.';
    expect(await rows()).toMatchObject([
      { forAsker: 'Noor Haddad', words: `${once} Not used yet.` },
      { forAsker: null, words: expect.stringMatching(/look things up\. Used\.$/) },
    ]);
    await as('selin').mutation(api.passes.takeBack, { requestId: id });
    expect((await rows())?.[0].words).toBe(`${once} Taken back by Selin Kaya, not used.`);
  });

  test('nothing is reported when nothing was decided', async () => {
    const { as } = await away();
    await as('selin').mutation(api.standIns.clear, {});
    expect(await as('selin').query(api.standIns.report, {})).toBeNull();
  });

  test('stops on the day by itself', async () => {
    const { as, t, ask, until } = await away();
    const requestId = await ask('mira', 'change', 'Refund');
    vi.useFakeTimers({ now: until + MINUTE, toFake: ['Date'] });
    const decline = {
      requestId,
      seen: { level: 'change' as const, version: 0 },
      decision: { type: 'decline' as const },
    };
    await expect(as('greta').mutation(api.requests.decide, decline)).rejects.toThrow('Only the');
    expect(await as('selin').query(api.standIns.mine, {})).toEqual({ standIn: null, youDecideFor: [] });
    const selin = await as('selin').query(api.people.me, {});
    if (!selin) throw new Error('No Selin');
    await t.mutation(internal.standIns.finish, { personId: selin.id });
    expect(await t.run(async (ctx) => (await ctx.db.get('people', selin.id))?.standIn ?? 'nobody')).toBe('nobody');
  });

  test('is chosen only by people who own tools, and never themselves', async () => {
    const { as, personId } = await company();
    const [mira, selin] = [await personId('mira'), await personId('selin')];
    const until = Date.now() + DAY;
    await expect(as('mira').mutation(api.standIns.set, { personId: selin, until })).rejects.toThrow('own a tool');
    await expect(as('selin').mutation(api.standIns.set, { personId: selin, until })).rejects.toThrow('someone else');
    await expect(as('selin').mutation(api.standIns.set, { personId: mira, until: 1 })).rejects.toThrow('not over yet');
  });
});

test('nobody reminds the owner while the person still has to answer', async () => {
  const { as, t, ask } = await company();
  const requestId = await ask('mira', 'change', 'Refund');
  await as('selin').mutation(api.requests.askBack, { requestId, text: 'Which ride?' });
  const wednesday = Date.UTC(2031, 0, 8, 10);
  vi.useFakeTimers({ now: wednesday, toFake: ['Date'] });
  const isEscalated = async () => await t.run(async (ctx) => (await ctx.db.get('requests', requestId))?.escalated);
  await t.mutation(internal.notify.escalate, {});
  expect(await isEscalated()).toBe(false);
  await ask('mira', 'change', 'Ride 88213');
  await t.mutation(internal.notify.escalate, {});
  expect(await isEscalated()).toBe(false);
  vi.setSystemTime(wednesday + DAY + MINUTE);
  await t.mutation(internal.notify.escalate, {});
  expect(await isEscalated()).toBe(true);
});
