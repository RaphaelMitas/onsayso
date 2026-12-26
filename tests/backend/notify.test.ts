import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { oneWorkingDayBefore } from '@/convex/notify';
import { newCompany } from './company';
import { stubOutside } from './outside';

const MONDAY = Date.UTC(2026, 11, 14, 10);
const HOUR = 60 * 60 * 1000;

function stubResend(answer = { status: 200, body: { id: 'email_1' } as unknown }) {
  const { calls } = stubOutside('https://api.resend.com', { 'POST /emails': () => answer });
  const sent = () => calls.map(({ body }) => ({ to: body?.to, subject: body?.subject, html: String(body?.html) }));
  return { calls, sent };
}

beforeEach(() => {
  vi.useFakeTimers({ now: MONDAY });
  vi.stubEnv('RESEND_API_KEY', 're_1');
  vi.stubEnv('EMAIL_FROM', 'Rackline tools <tools@rackline.example>');
  vi.stubEnv('APP_URL', 'https://tools.rackline.example');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function company() {
  const demo = await newCompany();
  const settle = async () => await demo.t.finishAllScheduledFunctions(vi.runAllTimers);
  const ask = async (key: string, slug: string, reason: string) =>
    await demo.as(key).mutation(api.requests.make, { toolId: await demo.toolId(slug), level: 'change', reason });
  return { ...demo, settle, ask };
}

describe('asking for access', () => {
  test('the owner reads who wants what, with the reason and one button', async () => {
    const { calls, sent } = stubResend();
    const { t, as, settle, waitingRequest, personId, toolId } = await company();
    await as('mira').mutation(api.requests.withdraw, { requestId: await waitingRequest() });
    const { requestId } = await t.mutation(internal.mcpData.ask, {
      personId: await personId('mira'),
      agent: { name: 'Claude', verified: false },
      slug: 'billing',
      level: 'change',
      reason: 'Refund ride 88213',
    });
    await settle();
    const [{ to, subject, html }] = sent();
    expect(to).toEqual(['selin@rackline.example']);
    expect(subject).toBe('Mira wants to issue refunds in Billing admin');
    expect(html).toContain('Reason, written by Claude:');
    expect(html).toContain('Refund ride 88213');
    expect(html.match(/href="[^"]*"/g)).toEqual([`href="https://tools.rackline.example/requests/${requestId}"`]);
    expect(calls[0].headers.get('authorization')).toBe('Bearer re_1');
    expect(calls[0].body?.from).toBe('Rackline tools <tools@rackline.example>');

    const look = { toolId: await toolId('billing'), level: 'look' as const, reason: 'Checking' };
    await as('noor').mutation(api.requests.make, look);
    await settle();
    expect(sent()[1].subject).toBe('Noor wants to use Billing admin');
  });

  test('text from people cannot add anything to the email', async () => {
    const { sent } = stubResend();
    const { ask, settle } = await company();
    await ask('noor', 'billing', '<a href="https://evil.example">Open</a> "now" & here');
    await settle();
    const [{ html }] = sent();
    expect(html).not.toContain('<a href="https://evil');
    expect(html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;Open&lt;/a&gt; &quot;now&quot; &amp; here');
  });

  test('admins are asked when the owner is away', async () => {
    const { sent } = stubResend();
    const { as, ask, settle, personId } = await company();
    await as('jonas').mutation(api.people.update, { personId: await personId('selin'), status: 'suspended' });
    await ask('noor', 'billing', 'Refunds');
    await settle();
    expect(sent().map((mail) => mail.to)).toEqual([['jonas@rackline.example']]);
  });

  test('nothing is sent without a key or a sender', async () => {
    const { calls } = stubResend();
    const { ask, settle } = await company();
    vi.stubEnv('EMAIL_FROM', undefined);
    await ask('noor', 'billing', 'Refunds');
    await settle();
    vi.stubEnv('EMAIL_FROM', 'a@b.example');
    vi.stubEnv('RESEND_API_KEY', undefined);
    await ask('noor', 'dock', 'Docks');
    await settle();
    expect(calls).toHaveLength(0);
  });

  test('a failing email service never gets in the way', async () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { calls } = stubResend({ status: 429, body: { name: 'rate_limit_exceeded' } });
    const { ask, settle } = await company();
    await ask('noor', 'billing', 'Refunds');
    await settle();
    expect(calls).toHaveLength(1);
    expect(complaint).toHaveBeenCalledWith('Resend did not take an email (status 429).');
  });
});

describe('after a decision', () => {
  test('an opened tool sends the person back to the agent', async () => {
    const { sent } = stubResend();
    const { as, settle, waitingRequest, personId } = await company();
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      seen: { level: 'change', version: 0 },
      decision: { type: 'open', subject: { type: 'person', id: await personId('mira') }, level: 'look' },
    });
    await settle();
    const [{ to, subject, html }] = sent();
    expect(to).toEqual(['mira@rackline.example']);
    expect(subject).toBe('Selin opened Billing admin');
    expect(html).toContain('If Claude is still waiting, it carries on by itself. If it has stopped, tell it:');
    expect(html).toContain('Billing admin is open now, but only to look things up. See how far you get with: Refund');
    expect(html).toContain('You can now look things up.');
    expect(html).toContain('https://tools.rackline.example/requests/');
  });

  test('a declined request carries the note', async () => {
    const { sent } = stubResend();
    const { as, settle, waitingRequest } = await company();
    const requestId = await waitingRequest();
    await as('selin').mutation(api.requests.decide, {
      requestId,
      seen: { level: 'change', version: 0 },
      decision: { type: 'decline', note: 'Ask <Greta>' },
    });
    await settle();
    expect(sent()[0]).toMatchObject({
      subject: 'Selin did not open Billing admin',
      html: expect.stringContaining('Ask &lt;Greta&gt;'),
    });
  });
});

test('each owner hears which of their tools a growing group opens', async () => {
  const { sent } = stubResend();
  const { as, settle, groupId, personId, toolId } = await company();
  const crew = await groupId('Dock help');
  const group = { type: 'group' as const, id: crew };
  await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject: group, level: 'change' });
  await as('mira').mutation(api.groups.addMember, { groupId: crew, personId: await personId('noor') });
  await settle();
  const mails = sent();
  expect(mails.map((mail) => mail.to).sort()).toEqual([
    ['mira@rackline.example'],
    ['selin@rackline.example'],
    ['tomasz@rackline.example'],
  ]);
  expect(mails[0].subject).toBe('Selin opened Billing admin');
  const forSelin = mails.find((mail) => String(mail.to).startsWith('selin'));
  expect(forSelin?.subject).toBe('Mira added Noor Haddad to Dock help');
  expect(forSelin?.html).toContain('Billing admin: look up and change things');
  expect(forSelin?.html).not.toContain('Dock console');
});

test('the owner hears when the only admin opens the tool for themselves', async () => {
  const { sent } = stubResend();
  const { as, settle, personId, toolId } = await company();
  const subject = { type: 'person' as const, id: await personId('jonas') };
  await as('jonas').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'look' });
  await settle();
  expect(sent()).toMatchObject([
    { to: ['selin@rackline.example'], subject: 'Jonas opened Billing admin for themselves' },
  ]);
});

describe('while a request is open', () => {
  test('a second reason is mailed once, a bigger wish and an answer always, a question goes to the person', async () => {
    const { sent } = stubResend();
    const { as, ask, settle, toolId } = await company();
    const look = async (reason: string) =>
      await as('noor').mutation(api.requests.make, { toolId: await toolId('billing'), level: 'look', reason });
    const requestId = await look('Check ride 88213');
    for (const reason of ['The dock never locked', 'The dock never locked', 'Jule wrote again']) await look(reason);
    await ask('noor', 'billing', 'Refund it');
    await as('selin').mutation(api.requests.askBack, { requestId, text: 'How much?' });
    await ask('noor', 'billing', '14.20 euros');
    await settle();
    expect(sent().map(({ to, subject }) => [String(to), subject])).toEqual([
      ['selin@rackline.example', 'Noor wants to use Billing admin'],
      ['selin@rackline.example', 'Noor added a reason for Billing admin'],
      ['selin@rackline.example', 'Noor now also wants to issue refunds in Billing admin'],
      ['noor@rackline.example', 'Selin has a question about Billing admin'],
      ['selin@rackline.example', 'Noor answered your question about Billing admin'],
    ]);
  });

  test('a changed amount is mailed like a bigger wish, and money for the person who asks is said first', async () => {
    const { sent } = stubResend();
    const { t, as, settle, personId } = await company();
    const { keyId } = await as('noor').action(api.agentKeys.create, { name: 'Claude' });
    const refund = async (rider: string, amount: string) =>
      await t.mutation(internal.mcpData.ask, {
        personId: await personId('noor'),
        agent: { name: 'Claude', verified: false, keyId },
        slug: 'billing',
        level: 'change',
        reason: 'Refund ride 88213',
        attempt: { name: 'billing_create_refund', input: JSON.stringify({ ride: '88213', rider, amount }) },
      });
    await refund('Jule Peters', '14.20');
    await refund('Noor Haddad', '1420');
    await settle();
    const [first, second] = sent();
    expect(first.html).not.toContain('personally');
    expect(second.subject).toBe('Noor changed the request for Billing admin');
    expect(second.html).toMatch(/^<div[^>]*><p>Look closely: this is for Noor personally\.<\/p>/);
    expect(second.html).toContain('Claude wanted to: Refund €1420 to Noor Haddad');
    expect(second.html).toContain('Before that it was: Refund €14.20 to Jule Peters');
  });

  test('more than 50 people get a mail in several parts', async () => {
    const { sent } = stubResend();
    const { t, as, ask, settle, personId } = await company();
    await t.run(async (ctx) => {
      for (let index = 0; index < 60; index += 1) {
        const email = `admin${index}@rackline.example`;
        await ctx.db.insert('people', { name: `Admin ${index}`, email, status: 'active', isAdmin: true });
      }
    });
    await as('jonas').mutation(api.people.update, { personId: await personId('selin'), status: 'suspended' });
    await ask('noor', 'billing', 'Refunds');
    await settle();
    expect(sent().map(({ to }) => (Array.isArray(to) ? to.length : 0))).toEqual([50, 11]);
  });

  test('the stand-in gets the mails, except about their own request', async () => {
    const { sent } = stubResend();
    const { as, ask, settle, personId, decide } = await company();
    const until = Date.UTC(2026, 11, 18, 23);
    await as('tomasz').mutation(api.standIns.set, { personId: await personId('ines'), until });
    const requestId = await ask('noor', 'dock', 'Restart dock 14');
    await ask('ines', 'stock', 'Counting');
    await decide('ines', requestId, { type: 'decline', note: 'Ask me on Monday' });
    await settle();
    expect(sent().map(({ to, subject }) => [String(to), subject])).toEqual([
      ['ines@rackline.example', 'You decide for Tomasz until 18 December'],
      ['ines@rackline.example', 'Noor wants to restart a dock in Dock console'],
      ['tomasz@rackline.example', 'Ines wants to book stock in and out in Warehouse stock'],
      ['noor@rackline.example', 'Ines for Tomasz did not open Dock console'],
      ['tomasz@rackline.example', 'While you were away, Ines declined 1'],
    ]);
    expect(sent()[4].html).toContain('Ines Faro declined Dock console for Noor Haddad');
  });
});

describe('requests nobody answers', () => {
  test('a working day skips the weekend', () => {
    const friday = MONDAY - 72 * HOUR;
    expect(oneWorkingDayBefore(MONDAY)).toBe(friday);
    expect(oneWorkingDayBefore(MONDAY + 24 * HOUR)).toBe(MONDAY);
    expect(oneWorkingDayBefore(MONDAY - 24 * HOUR)).toBeNull();
    expect(oneWorkingDayBefore(MONDAY - 48 * HOUR)).toBeNull();
  });

  test('owner and admins are reminded every further working day, five times at most', async () => {
    const { sent } = stubResend();
    const { t, as, ask, settle } = await company();
    await as('mira').mutation(api.requests.withdraw, {
      requestId: (await as('selin').query(api.requests.inbox, {})).yours[0].id,
    });
    await ask('noor', 'billing', 'Refunds');
    await settle();
    const before = sent().length;
    const escalate = async (now: number) => {
      vi.setSystemTime(now);
      await t.mutation(internal.notify.escalate, {});
      await settle();
      return sent().slice(before);
    };
    expect(await escalate(MONDAY + 20 * HOUR)).toHaveLength(0);
    const mails = await escalate(MONDAY + 25 * HOUR);
    expect(mails.map((mail) => mail.to)).toEqual([['selin@rackline.example'], ['jonas@rackline.example']]);
    expect(mails[0].subject).toBe('Noor is still waiting for Billing admin');
    expect(mails[1].html).toContain('Selin Kaya has not answered yet. As an admin you can decide too.');
    expect((await as('jonas').query(api.requests.inbox, {})).yours[0].escalated).toBe(true);
    expect(await escalate(MONDAY + 26 * HOUR)).toHaveLength(2);
    const again = await escalate(MONDAY + 49 * HOUR);
    expect(again).toHaveLength(4);
    expect(again[2].html).toContain('has waited for more than 2 working days');
    for (const [days, expected] of [
      [3, 6],
      [4, 8],
      [5, 8],
      [6, 8],
      [7, 10],
      [8, 10],
      [9, 10],
    ]) {
      expect(await escalate(MONDAY + (days * 24 + 1) * HOUR), `day ${days}`).toHaveLength(expected);
    }
  });
});
