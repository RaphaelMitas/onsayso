import { afterEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { api, internal } from '@/convex/_generated/api';
import dockConsole from '@/examples/dock-console/connector.json';
import { offersOf } from '@/connector/config';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';
import { stubOutside } from './outside';

const DAY = 24 * 60 * 60_000;
const HOUR = 60 * 60_000;
const jule = { rider: 'Jule Peters', email: 'jule@new.example' };
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };
const mailed = z.object({ mails: z.array(z.object({ to: z.array(z.string()), subject: z.string() })) });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function withRecords<T extends Awaited<ReturnType<typeof newCompany>>>(company: T) {
  const { t, as } = company;
  const changes = async () =>
    (
      await as('jonas').query(api.changes.list, { from: 0, to: Number.MAX_SAFE_INTEGER, words: '', page: 'all' })
    ).rows.map(({ actor, detail }) => [actor, detail]);
  const mails = async () =>
    await t.run(async (ctx) => {
      const jobs = await ctx.db.system.query('_scheduled_functions').take(200);
      return jobs.flatMap(({ args }) => mailed.safeParse(args[0]).data?.mails ?? []);
    });
  const settings = async () => await as('jonas').query(api.settings.get, {});
  return { ...company, changes, mails, settings };
}

describe('pausing all AI apps', () => {
  const reason = 'Strange refunds since this morning';

  test('stops every agent call and every waiting check with a sentence to pass on, not the browser', async () => {
    const { as, agentOf, waitingCheck, lastCalls, toolId } = await newCompanyWithAgents();
    const { call } = await agentOf('selin');
    await call('billing_create_refund', refund);
    const { id: checkId } = await waitingCheck('selin');
    await as('jonas').mutation(api.settings.pauseAgents, { reason });
    for (const name of ['billing_find_payment', 'find_tools', 'request_access', 'wait_for']) {
      const answer = await call(name, { ride: '88213', id: checkId });
      expect(answer).toMatchObject({ failed: true });
      expect(answer.text).toContain('Jonas Weil paused all AI apps');
      expect(answer.text).toContain(reason);
    }
    await as('selin').mutation(api.checks.decide, { checkId, go: true, remember: false });
    expect((await lastCalls())[0]).toMatchObject({ status: 'refused', problem: expect.stringContaining(reason) });
    const opened = await as('selin').action(api.tickets.open, { toolId: await toolId('billing') });
    expect(opened.url).toContain('billing');
    expect(await as('mira').query(api.settings.notices, {})).toMatchObject({ paused: { by: 'Jonas Weil', reason } });
    await as('jonas').mutation(api.settings.resumeAgents, {});
    expect((await call('billing_find_payment', { ride: '88213' })).failed).toBe(false);
    expect(await as('mira').query(api.settings.notices, {})).toMatchObject({ paused: null });
  });

  test('a job that waits for the office connector is refused too', async () => {
    const { t, as, agentOf } = await newCompanyWithAgents();
    const { key } = await as('jonas').action(api.connectors.create, { name: 'Office' });
    await t.mutation(api.connectors.announce, { key, offers: offersOf(dockConsole) });
    const { call } = await agentOf('mira');
    const answer = call('dock_dock_status', { dock: '14' });
    const jobId = await vi.waitFor(async () => {
      const [id] = await t.query(api.jobs.waiting, { key });
      if (!id) throw new Error('Not queued yet');
      return id;
    });
    await as('jonas').mutation(api.settings.pauseAgents, { reason });
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toBeNull();
    expect((await answer).text).toContain(reason);
  });

  test('only an admin can, with a reason, and it is written down and mailed to owners and admins', async () => {
    const { as, changes, mails } = await withRecords(await newCompany());
    await expect(as('selin').mutation(api.settings.pauseAgents, { reason })).rejects.toThrow('Only admins');
    await expect(as('jonas').mutation(api.settings.pauseAgents, { reason: ' ' })).rejects.toThrow('Say why');
    await as('jonas').mutation(api.settings.pauseAgents, { reason });
    await expect(as('selin').mutation(api.settings.resumeAgents, {})).rejects.toThrow('Only admins');
    await as('jonas').mutation(api.settings.resumeAgents, {});
    expect((await changes()).slice(0, 2)).toEqual([
      ['Jonas Weil', 'Let all AI apps work again'],
      ['Jonas Weil', `Paused all AI apps: ${reason}`],
    ]);
    const [pause, resume] = await mails();
    expect(pause.subject).toBe('All AI apps are paused at Rackline');
    expect(pause.to.sort()).toEqual(
      ['jonas', 'lena', 'priya', 'selin', 'tomasz'].map((key) => `${key}@rackline.example`),
    );
    expect(resume.subject).toBe('AI apps work again at Rackline');
  });
});

test('a tool paused by an admin stays paused until an admin turns it on', async () => {
  const { as, toolId } = await newCompany();
  const billing = await toolId('billing');
  const set = (key: string, status: 'active' | 'paused') =>
    as(key).mutation(api.tools.update, { toolId: billing, status });
  await set('selin', 'paused');
  await set('selin', 'active');
  await set('jonas', 'paused');
  await expect(set('selin', 'active')).rejects.toThrow('Only an admin can turn it on again');
  await set('selin', 'paused');
  await expect(set('selin', 'active')).rejects.toThrow('Only an admin can turn it on again');
  await set('jonas', 'active');
  await set('selin', 'paused');
  await set('selin', 'active');
});

describe('disconnecting AI apps', () => {
  test('a key can be taken back by its person or an admin, nobody else, and the person sees it', async () => {
    const { as, post, agentOf, personId } = await newCompanyWithAgents();
    const { key, call } = await agentOf('mira', 'Cursor');
    const second = await agentOf('mira', 'Claude');
    await call('find_tools');
    const mira = await personId('mira');
    const list = async (viewer: string) => await as(viewer).query(api.agentKeys.connected, { personId: mira });
    await expect(list('selin')).rejects.toThrow('Only admins');
    const cursor = (await list('jonas')).find(({ name }) => name === 'Cursor');
    if (cursor?.app.type !== 'key') throw new Error('Cursor is not connected');
    const one = { personId: mira, app: cursor.app };
    await expect(as('selin').mutation(api.agentKeys.disconnect, one)).rejects.toThrow('Only admins');
    await as('jonas').mutation(api.agentKeys.disconnect, one);
    const status = async (token: string) =>
      (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, token)).status === 401 ? 'out' : 'in';
    expect([await status(key), await status(second.key)]).toEqual(['out', 'in']);
    const [latest] = await as('mira').query(api.changes.aboutMe, {});
    expect(latest).toMatchObject({ actor: 'Jonas Weil', detail: 'Disconnected Cursor of Mira Adler' });
    await as('mira').mutation(api.agentKeys.disconnect, { personId: mira, app: { type: 'all' } });
    expect(await status(second.key)).toBe('out');
    expect((await list('mira')).filter(({ app }) => app.type === 'key')).toEqual([]);
  });

  test('ends what the app has waiting, and only that', async () => {
    const { as, agentOf, personId, lastCalls } = await newCompanyWithAgents();
    const cursor = await agentOf('mira', 'Cursor');
    const claude = await agentOf('mira', 'Claude');
    await cursor.call('rider_edit_rider_email', jule);
    await claude.call('rider_edit_rider_email', { ...jule, rider: 'Amir Sadeghi' });
    const waiting = async () => await as('mira').query(api.checks.waiting, {});
    const checkIds = (await waiting()).map(({ id }) => id);
    const apps = await as('mira').query(api.agentKeys.connected, { personId: await personId('mira') });
    const { app } = apps.find(({ name }) => name === 'Cursor') ?? apps[0];
    await as('mira').mutation(api.agentKeys.disconnect, { personId: await personId('mira'), app });
    expect((await waiting()).map(({ agent }) => agent)).toEqual(['Claude']);
    await as('mira').mutation(api.checks.decideAll, { checkIds });
    expect(await lastCalls(2)).toMatchObject([
      { agent: 'Claude', status: 'running' },
      { agent: 'Cursor', status: 'refused', problem: 'Cursor is not connected any more, so nothing was done.' },
    ]);
  });

  test('stops a yes that has not run yet, and a job the office has not picked up', async () => {
    const { t, as, agentOf, personId, waitingCheck, runScheduled } = await newCompanyWithAgents();
    const { key } = await as('jonas').action(api.connectors.create, { name: 'Office' });
    await t.mutation(api.connectors.announce, { key, offers: offersOf(dockConsole) });
    const { call } = await agentOf('mira');
    await call('rider_edit_rider_email', jule);
    const { id: checkId } = await waitingCheck('mira');
    const looking = call('dock_dock_status', { dock: '14' });
    const jobId = await vi.waitFor(async () => {
      const [id] = await t.query(api.jobs.waiting, { key });
      if (!id) throw new Error('Not queued yet');
      return id;
    });
    await as('mira').mutation(api.checks.decide, { checkId, go: true, remember: false });
    await as('mira').mutation(api.agentKeys.disconnect, { personId: await personId('mira'), app: { type: 'all' } });
    expect(await t.query(api.jobs.waiting, { key })).toEqual([]);
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toBeNull();
    expect((await looking).text).toContain('is not connected any more');
    await runScheduled();
    expect(await as('mira').query(api.checks.get, { checkId })).toMatchObject({ status: 'failed' });
  });

  test('also ends for a paused person, together with what was allowed once', async () => {
    const { t, as, agentOf, decide, personId, waitingRequest } = await newCompanyWithAgents();
    const mira = await personId('mira');
    const { call } = await agentOf('mira');
    const input = refund;
    await call('request_access', {
      tool: 'billing',
      level: 'change',
      reason: 'The dock never locked',
      action: 'billing_create_refund',
      input,
    });
    await decide('selin', await waitingRequest(), { type: 'once' });
    await call('billing_create_refund', refund);
    await call('rider_edit_rider_email', jule);
    expect(await as('mira').query(api.checks.waiting, {})).toHaveLength(2);
    await as('jonas').mutation(api.people.update, { personId: mira, status: 'suspended' });
    await as('jonas').mutation(api.people.update, { personId: mira, status: 'active' });
    expect(await as('mira').query(api.checks.waiting, {})).toEqual([]);
    expect(await t.run(async (ctx) => await ctx.db.query('passes').first())).toBeNull();
    expect((await as('mira').query(api.changes.aboutMe, {})).map(({ detail }) => detail)).toContainEqual(
      expect.stringContaining('“Issue refunds” was allowed once and not used'),
    );
  });

  test('an app that signs in again has to ask again', async () => {
    const { t, as, personId, toolId } = await newCompanyWithAgents();
    const mira = await personId('mira');
    const agent = { name: 'Claude', verified: true };
    const start = async () =>
      await t.mutation(internal.calls.start, {
        personId: mira,
        agent,
        name: 'rider_edit_rider_email',
        input: JSON.stringify(jule),
      });
    const place = { toolId: await toolId('rider'), action: 'edit_rider_email' };
    await as('mira').mutation(api.agentSettings.set, { ...place, choice: 'run' });
    expect((await start()).type).toBe('run');
    const asked = async () => {
      const started = await start();
      if (started.type !== 'ask') throw new Error('Nobody was asked');
      return started.checkId;
    };
    await as('mira').mutation(api.agentSettings.set, { ...place, choice: 'ask' });
    const remembered = { checkId: await asked(), go: true, remember: true };
    await as('mira').mutation(api.checks.decide, remembered);
    expect((await start()).type).toBe('run');
    await as('mira').mutation(api.agentKeys.disconnect, { personId: mira, app: { type: 'signIn', agent: 'Claude' } });
    expect(await start()).toMatchObject({ type: 'refused', problem: expect.stringContaining('not connected') });
    const back = { personId: mira, agent: 'Claude', verified: true, issuedAt: Date.now() + HOUR, sid: 'again' };
    expect(await t.mutation(internal.agentKeys.arrive, back)).toBe(true);
    expect((await start()).type).toBe('ask');
    expect(await as('mira').query(api.agentSettings.apps, { toolId: place.toolId })).toEqual([]);
  });

  test('ending a sign-in at WorkOS ends exactly the apps that were meant, and is tried again when it fails', async () => {
    const { t } = await newCompany();
    vi.stubEnv('DEMO_JWKS', undefined);
    vi.stubEnv('WORKOS_API_KEY', 'sk_test_1');
    vi.stubEnv('AUTHKIT_DOMAIN', 'rackline.authkit.example');
    const apps = [
      { application: { id: 'conn_app_1', client_id: 'https://claude.ai/oauth/client.json' } },
      { application: { id: 'conn_app_2', client_id: 'https://chatgpt.com/client.json' } },
    ];
    const path = '/user_management/users/user_mira/authorized_applications';
    const routes = {
      [`GET ${path}`]: () => ({ body: { data: apps } }),
      [`DELETE ${path}/conn_app_1`]: () => ({ status: 200, body: null }),
    };
    const { calls } = stubOutside('https://api.workos.com', routes);
    await t.action(internal.agentKeys.release, { subject: 'user_mira', agent: 'Claude', attempt: 0 });
    expect(calls.map(({ route }) => route)).toEqual([`GET ${path}`, `DELETE ${path}/conn_app_1`]);
    stubOutside('https://api.workos.com', {});
    await t.action(internal.agentKeys.release, { subject: 'user_mira', agent: null, attempt: 0 });
    const again = await t.run(async (ctx) => await ctx.db.system.query('_scheduled_functions').take(10));
    expect(again.map(({ args }) => args[0])).toContainEqual({ subject: 'user_mira', agent: null, attempt: 1 });
  });
});

describe('keeping records for a shorter time', () => {
  const daily = async ({ t }: Awaited<ReturnType<typeof newCompany>>) => await t.mutation(internal.cleanup.daily, {});

  test('starts after 7 days, is announced to everyone and can be undone until then', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 10) });
    const company = await withRecords(await newCompany());
    const { as, changes } = company;
    const kept = async () => await as('mira').query(api.settings.whatWeStore, {});
    const set = async (retentionDays: number) => await as('jonas').mutation(api.settings.update, { retentionDays });
    await set(30);
    const at = Date.now() + 7 * DAY;
    expect(await kept()).toMatchObject({ retentionDays: 90, retentionCut: { days: 30 } });
    vi.setSystemTime(at - HOUR);
    await daily(company);
    expect(await kept()).toMatchObject({ retentionDays: 90, retentionCut: { days: 30 } });
    await set(90);
    expect(await kept()).toMatchObject({ retentionDays: 90, retentionCut: null });
    await set(30);
    vi.setSystemTime(Date.now() + 7 * DAY + HOUR);
    await daily(company);
    expect(await kept()).toMatchObject({ retentionDays: 30, retentionCut: null });
    await set(120);
    expect(await kept()).toMatchObject({ retentionDays: 120, retentionCut: null });
    expect((await changes()).slice(0, 5)).toEqual([
      ['Jonas Weil', 'Activity is kept: 30 days, now 120 days'],
      [null, 'Activity is kept: 90 days, now 30 days, as announced'],
      ['Jonas Weil', 'Activity is kept: 90 days, in 7 days only 30 days. It can be undone until then'],
      ['Jonas Weil', 'Activity is no longer going to be cut to 30 days'],
      ['Jonas Weil', 'Activity is kept: 90 days, in 7 days only 30 days. It can be undone until then'],
    ]);
  });
});

describe('a directory that stops updating', () => {
  test('mails admins once after an hour and shows it to them until it works again', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 10) });
    const { t, as, mails, settings } = await withRecords(await newCompany());
    vi.stubEnv('DEMO_JWKS', undefined);
    vi.stubEnv('WORKOS_API_KEY', 'sk_test_1');
    stubOutside('https://api.workos.com', {});
    const run = async () => await t.action(internal.directory.sync, {}).catch(() => null);
    const banner = async (key: string) => (await as(key).query(api.settings.notices, {})).directoryFailingSince;
    await run();
    const start = Date.now();
    vi.setSystemTime(start + 50 * 60_000);
    await run();
    expect([await mails(), await banner('jonas')]).toEqual([[], null]);
    for (const minutes of [60, 70, 80]) {
      vi.setSystemTime(start + minutes * 60_000);
      await run();
    }
    expect(await mails()).toMatchObject([
      { to: ['jonas@rackline.example'], subject: 'The company directory has stopped updating' },
    ]);
    expect([await banner('jonas'), await banner('mira')]).toEqual([expect.any(Number), null]);
    await t.mutation(internal.directory.note, { applied: { people: 12, groups: 4 }, problem: null });
    expect(await banner('jonas')).toBeNull();
    expect((await settings()).connected.directory).toBe('connected');
  });
});
