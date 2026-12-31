import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import dockConsole from '@/examples/dock-console/connector.json';
import { offersOf } from '@/connector/config';
import { newCompanyWithAgents } from './agent';

const [dockOffer] = offersOf(dockConsole);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function newOffice() {
  const company = await newCompanyWithAgents();
  const { t, as } = company;
  const { key, connectorId } = await as('jonas').action(api.connectors.create, { name: 'Office' });
  await t.mutation(api.connectors.announce, { key, offers: [dockOffer] });
  const nextJob = async () => {
    for (;;) {
      const [jobId] = await t.query(api.jobs.waiting, { key });
      if (jobId) return jobId;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  return { ...company, key, connectorId, nextJob };
}

describe('tools behind the office connector', () => {
  test('a job goes to the connector with the acting person and comes back', async () => {
    const { t, key, agentOf, nextJob, lastCalls } = await newOffice();
    const { call } = await agentOf('mira');
    const answer = call('dock_dock_status', { dock: '14' });
    const jobId = await nextJob();
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toEqual({
      tool: 'dock',
      action: 'dock_status',
      input: '{"dock":"14"}',
      person: 'mira@rackline.example',
    });
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toBeNull();
    await t.mutation(api.jobs.report, { key, jobId, outcome: { ok: true, text: 'Dock 14 is offline' } });
    expect(await answer).toEqual({ text: 'Dock 14 is offline', failed: false });
    expect((await lastCalls())[0].status).toBe('done');
    expect(await t.run(async (ctx) => await ctx.db.query('jobs').first())).toBeNull();
  });

  test('access removed after queueing stops the job at the last moment', async () => {
    const { t, as, key, toolId, groupId, agentOf, nextJob, lastCalls } = await newOffice();
    const { call } = await agentOf('mira');
    const answer = call('dock_dock_status', { dock: '14' });
    const jobId = await nextJob();
    await as('tomasz').mutation(api.grants.set, {
      toolId: await toolId('dock'),
      subject: { type: 'group', id: await groupId('Dock help') },
      level: null,
    });
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toBeNull();
    expect((await answer).text).toContain('locked for Mira Adler');
    expect((await lastCalls())[0].status).toBe('refused');
  });

  test('a connector that vanishes after claiming a change leaves it unknown', async () => {
    const { t, as, key, agentOf, nextJob, waitingCheck, lastCalls } = await newOffice();
    const { call } = await agentOf('omar');
    await call('dock_restart_dock', { dock: '14' });
    const { id } = await waitingCheck('omar');
    await as('omar').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    const jobId = await nextJob();
    await t.mutation(api.jobs.claim, { key, jobId });
    await t.mutation(internal.jobs.abandon, { jobId });
    expect((await call('wait_for', { id })).text).toContain('not clear if this went through');
    expect((await lastCalls())[0].status).toBe('unknown');
    expect((await as('omar').query(api.checks.get, { checkId: id }))?.status).toBe('unknown');
    await t.mutation(api.jobs.report, { key, jobId, outcome: { ok: true, text: 'late' } });
    expect((await lastCalls())[0].status).toBe('unknown');
  });

  test('nobody claims it: offline, and it can no longer be claimed', async () => {
    const { t, key, agentOf, nextJob } = await newOffice();
    const { call } = await agentOf('mira');
    const answer = call('dock_dock_status', { dock: '14' });
    const jobId = await nextJob();
    await t.mutation(internal.jobs.expire, { jobId });
    expect(await t.mutation(api.jobs.claim, { key, jobId })).toBeNull();
    expect((await answer).text).toContain('office computer is offline');
  });

  test('a wrong, foreign or revoked key gets nothing', async () => {
    const { t, as, key, connectorId, agentOf, nextJob } = await newOffice();
    const { key: foreign } = await as('jonas').action(api.connectors.create, { name: 'Other office' });
    const { call } = await agentOf('mira');
    const answer = call('dock_dock_status', { dock: '14' });
    const jobId = await nextJob();
    expect(await t.query(api.jobs.waiting, { key: foreign })).toEqual([]);
    expect(await t.mutation(api.jobs.claim, { key: foreign, jobId })).toBeNull();
    await as('jonas').mutation(api.connectors.revoke, { connectorId });
    await expect(t.mutation(api.jobs.claim, { key, jobId })).rejects.toThrow('no longer connected');
    await expect(t.mutation(api.connectors.heartbeat, { key: 'klc_no' })).rejects.toThrow('no longer connected');
    await t.mutation(internal.jobs.expire, { jobId });
    expect((await answer).failed).toBe(true);
    expect((await call('dock_dock_status', { dock: '14' })).text).toContain('not connected to the office network');
  });
});

describe('what a connector offers', () => {
  const printer = {
    slug: 'printer',
    name: 'Printer',
    description: 'Labels.',
    actions: [{ ...dockOffer.actions[0], name: 'queue' }],
  };

  test('an offer opens nothing until an admin adds it for an owner', async () => {
    const { t, as, key, connectorId, personId, levelOf } = await newOffice();
    await t.mutation(api.connectors.announce, { key, offers: [dockOffer, printer] });
    expect(await levelOf('omar', 'printer')).toBeNull();
    const add = { connectorId, offer: 'printer', ownerId: await personId('omar') };
    await expect(as('omar').mutation(api.connectors.addTool, add)).rejects.toThrow('Only admins');
    expect(await as('jonas').mutation(api.connectors.addTool, add)).toEqual({ slug: 'printer', ownerHasAccess: true });
    expect(await levelOf('omar', 'printer')).toBe('look');
    expect(await levelOf('mira', 'printer')).toBeNull();
    await expect(as('jonas').mutation(api.connectors.addTool, add)).rejects.toThrow('already a tool');
  });

  test('with two admins, nobody opens an office tool for themselves by adding it', async () => {
    const { t, as, key, connectorId, personId, levelOf } = await newOffice();
    await t.mutation(api.connectors.announce, { key, offers: [dockOffer, printer] });
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    const add = { connectorId, offer: 'printer', ownerId: await personId('jonas') };
    const added = await as('jonas').mutation(api.connectors.addTool, add);
    expect(added).toEqual({ slug: 'printer', ownerHasAccess: false });
    expect(await levelOf('jonas', 'printer')).toBeNull();
  });

  test('adding a tool again through a new connector saves the new owner and opens it for them', async () => {
    const { t, as, connectorId, personId, toolId, levelOf } = await newOffice();
    await as('jonas').mutation(api.connectors.revoke, { connectorId });
    vi.stubEnv('DEMO_JWKS', undefined);
    const next = await as('jonas').action(api.connectors.create, { name: 'New office' });
    await t.mutation(api.connectors.announce, { key: next.key, offers: [dockOffer] });
    const add = { connectorId: next.connectorId, offer: 'dock', ownerId: await personId('noor') };
    expect((await as('jonas').mutation(api.connectors.addTool, add)).ownerHasAccess).toBe(true);
    vi.useFakeTimers({ now: Date.now() + 25 * 60 * 60_000, toFake: ['Date'] });
    await as('noor').mutation(api.tools.update, { toolId: await toolId('dock'), status: 'active' });
    expect((await as('noor').query(api.tools.get, { slug: 'dock' }))?.owner.name).toBe('Noor Haddad');
    expect(await levelOf('noor', 'dock')).toBe('change');
  });

  test('a connector can never move the web page of a tool', async () => {
    const { t, as, key } = await newOffice();
    const page = async () => (await as('tomasz').query(api.tools.get, { slug: 'dock' }))?.webUrl;
    expect(await page()).toBe('http://localhost:4600/');
    await t.mutation(api.connectors.announce, { key, offers: [{ ...dockOffer, webUrl: 'https://evil.example/' }] });
    expect(await page()).toBe('http://localhost:4600/');
  });

  test('a look up that becomes a change asks first', async () => {
    const { t, as, key } = await newOffice();
    const [status, restart] = dockOffer.actions;
    const offers = [{ ...dockOffer, actions: [{ ...status, level: 'change' as const }, restart] }];
    await t.mutation(api.connectors.announce, { key, offers });
    const dock = await as('tomasz').query(api.tools.get, { slug: 'dock' });
    expect(dock?.actions.find((action) => action.name === 'dock_status')).toMatchObject({
      level: 'change',
      check: 'ask',
    });
  });

  test('new and changed actions stay off until the owner turns them on', async () => {
    const { t, as, key, agentOf } = await newOffice();
    const { names } = await agentOf('omar');
    expect(await names()).toContain('dock_restart_dock');
    const [status, restart] = dockOffer.actions;
    const wipe = { ...restart, name: 'wipe_dock', title: 'Wipe a dock' };
    await t.mutation(api.connectors.announce, {
      key,
      offers: [{ ...dockOffer, actions: [status, { ...restart, level: 'look' }, wipe] }],
    });
    const seen = await names();
    expect(seen).toContain('dock_dock_status');
    expect(seen).not.toContain('dock_restart_dock');
    expect(seen).not.toContain('dock_wipe_dock');
    const dock = await as('tomasz').query(api.tools.get, { slug: 'dock' });
    expect(dock?.actions.filter((action) => !action.enabled).map((action) => action.name)).toEqual([
      'restart_dock',
      'wipe_dock',
    ]);
  });
});
