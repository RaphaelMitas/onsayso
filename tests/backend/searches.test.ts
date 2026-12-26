import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';

const DAY = 24 * 60 * 60_000;
const firstPage = { numItems: 20, cursor: null };

afterEach(() => vi.unstubAllEnvs());

async function companyWithRides() {
  const company = await newCompanyWithAgents();
  const { as, agentOf, toolId, personId } = company;
  for (const key of ['mira', 'karla']) {
    const { call } = await agentOf(key);
    await call('rider_find_ride', { ride: key === 'mira' ? '88190' : '88213' });
  }
  const rider = await toolId('rider');
  const search = async (viewer: string, change: { words?: string; days?: number; reason?: string } = {}) =>
    await as(viewer).mutation(api.searches.open, {
      toolId: rider,
      from: Date.now() - (change.days ?? 1) * DAY,
      to: Date.now() + DAY,
      words: change.words ?? '88213',
      reason: change.reason ?? 'The rider complained',
    });
  const found = async (viewer: string, searchId: string) => await as(viewer).query(api.searches.get, { searchId });
  const lookedAt = async (key: string) => await as(key).query(api.activity.viewsOfMe, {});
  const withGuardian = async () =>
    await as('jonas').mutation(api.settings.nameGuardian, { personId: await personId('greta') });
  return { ...company, search, found, lookedAt, withGuardian };
}

describe('what happened in a tool', () => {
  test('the owner finds matching actions, and exactly the people shown see who looked and why', async () => {
    const { search, found, lookedAt } = await companyWithRides();
    const searchId = await search('lena');
    const result = await found('lena', searchId);
    expect(result?.calls.map(({ person, inputs, status }) => [person, inputs, status])).toEqual([
      ['Karla Voss', '{"ride":"88213"}', 'done'],
      ['Mira Adler', '{"ride":"88213"}', 'done'],
    ]);
    for (const key of ['karla', 'mira']) {
      expect(await lookedAt(key)).toMatchObject([
        { viewer: 'Lena Okafor', reason: 'The rider complained', search: { tool: 'Rider accounts' } },
      ]);
    }
    expect(await lookedAt('noor')).toEqual([]);
  });

  test('only for the owner and admins, with a reason, words and at most 7 days', async () => {
    const { search } = await companyWithRides();
    await expect(search('mira')).rejects.toThrow('Only the owner of this tool or an admin');
    await expect(search('lena', { reason: ' ' })).rejects.toThrow('Say why');
    await expect(search('lena', { words: 'a' })).rejects.toThrow('Enter what to look for');
    await expect(search('lena', { days: 8 })).rejects.toThrow('at most 7 days');
    await search('jonas');
  });

  test('later actions never join, nobody else sees it, it closes, and it opens no full record', async () => {
    const { t, as, agentOf, search, found, personId } = await companyWithRides();
    const searchId = await search('jonas');
    const { call } = await agentOf('lena');
    await call('rider_find_ride', { ride: '88213' });
    expect((await found('jonas', searchId))?.calls).toHaveLength(2);
    expect(await found('lena', searchId)).toBeNull();
    const views = await t.run(async (ctx) => await ctx.db.query('recordViews').take(10));
    expect(views.map((view) => view.personId)).toContain(await personId('mira'));
    for (const { _id: viewId } of views) {
      expect(await as('jonas').query(api.activity.view, { viewId })).toBeNull();
      await expect(as('jonas').query(api.activity.record, { viewId, paginationOpts: firstPage })).rejects.toThrow();
    }
    await t.mutation(internal.searches.close, { searchId });
    expect(await found('jonas', searchId)).toBeNull();
  });
});

test('a busy tool with long inputs can be searched, and the answer says that older ones are missing', async () => {
  const { t, as, toolId, personId } = await newCompany({ transactionLimits: true });
  const [rider, mira] = [await toolId('rider'), await personId('mira')];
  const text = 'a '.repeat(1000);
  const call = { personId: mira, toolId: rider, toolName: 'Rider accounts', actionTitle: 'Look up a ride' };
  const details = { agent: 'Claude', agentVerified: true, door: 'agent' as const, account: 'none' as const };
  for (let batch = 0; batch < 5; batch += 1) {
    await t.run(async (ctx) => {
      const inputs = JSON.stringify({ ride: '88213', text });
      const row = { ...call, ...details, inputs, label: text, status: 'done' as const };
      for (let index = 0; index < 1000; index += 1) await ctx.db.insert('calls', row);
    });
  }
  const days = { from: Date.now() - DAY, to: Date.now() + DAY };
  const search = { toolId: rider, ...days, words: '88213', reason: 'The rider complained' };
  const searchId = await as('lena').mutation(api.searches.open, search);
  expect(await as('lena').query(api.searches.get, { searchId })).toMatchObject({ isCut: true });
}, 30_000);

describe('a second person who has to agree', () => {
  test('nothing opens and nobody is shown before the yes', async () => {
    const { as, search, found, lookedAt, withGuardian } = await companyWithRides();
    await withGuardian();
    const searchId = await search('lena');
    expect(await found('lena', searchId)).toMatchObject({ state: { is: 'waiting', by: 'Greta Lind' }, calls: [] });
    await expect(as('lena').mutation(api.searches.openAgreed, { searchId })).rejects.toThrow('Nobody agreed');
    const ask = { kind: 'search' as const, id: searchId };
    await expect(as('jonas').mutation(api.agreements.answer, { ask, agree: true })).rejects.toThrow('Only the person');
    expect(await as('lena').query(api.agreements.waiting, {})).toBeNull();
    expect(await as('greta').query(api.agreements.waiting, {})).toMatchObject([{ by: 'Lena Okafor', ask }]);
    await as('greta').mutation(api.agreements.answer, { ask, agree: true });
    expect(await found('lena', searchId)).toMatchObject({ state: { is: 'agreed' }, calls: [] });
    expect(await lookedAt('mira')).toEqual([]);
    await as('lena').mutation(api.searches.openAgreed, { searchId });
    expect((await found('lena', searchId))?.calls).toHaveLength(2);
    expect(await lookedAt('mira')).toMatchObject([{ viewer: 'Lena Okafor', agreedBy: 'Greta Lind' }]);
  });

  test('a record stays closed after a no', async () => {
    const { as, personId, lookedAt, withGuardian } = await companyWithRides();
    await withGuardian();
    const mira = await personId('mira');
    const viewId = await as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: 'Wrong refund' });
    const record = async () => await as('jonas').query(api.activity.record, { viewId, paginationOpts: firstPage });
    await expect(record()).rejects.toThrow('closed');
    const ask = { kind: 'record' as const, id: viewId };
    await as('greta').mutation(api.agreements.answer, { ask, agree: false });
    await expect(as('greta').mutation(api.agreements.answer, { ask, agree: true })).rejects.toThrow('already answered');
    await expect(as('jonas').mutation(api.activity.openAgreed, { viewId })).rejects.toThrow('Nobody agreed');
    await expect(record()).rejects.toThrow('closed');
    expect(await as('jonas').query(api.activity.view, { viewId })).toMatchObject({ state: { is: 'declined' } });
    expect(await lookedAt('mira')).toEqual([]);

    const again = await as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: 'Wrong refund' });
    await as('greta').mutation(api.agreements.answer, { ask: { kind: 'record', id: again }, agree: true });
    await as('jonas').mutation(api.activity.openAgreed, { viewId: again });
    const opened = await as('jonas').query(api.activity.record, { viewId: again, paginationOpts: firstPage });
    expect(opened.page.length).toBeGreaterThan(0);
    expect(await lookedAt('mira')).toMatchObject([{ viewer: 'Jonas Weil', agreedBy: 'Greta Lind' }]);
  });

  test('the rule ends only with that person’s yes, and that person never looks alone', async () => {
    const { as, personId, withGuardian } = await companyWithRides();
    const [mira, greta, jonas] = [await personId('mira'), await personId('greta'), await personId('jonas')];
    const name = (key: string, id: typeof mira) => as(key).mutation(api.settings.nameGuardian, { personId: id });
    await expect(name('jonas', jonas)).rejects.toThrow('Choose someone else');
    await expect(name('mira', greta)).rejects.toThrow('Only admins');
    await withGuardian();
    await expect(name('jonas', mira)).rejects.toThrow('Greta Lind has to agree');
    await as('jonas').mutation(api.people.update, { personId: greta, isAdmin: true });
    const open = (key: string) => as(key).mutation(api.activity.openRecord, { personId: mira, reason: 'Wrong refund' });
    await expect(open('greta')).rejects.toThrow('can’t look yourself');
    await expect(as('greta').mutation(api.settings.askToEndGuardian, {})).rejects.toThrow('Another admin');
    const guardian = async () => (await as('jonas').query(api.settings.get, {})).guardian;
    for (const agree of [false, true]) {
      await as('jonas').mutation(api.settings.askToEndGuardian, {});
      expect(await guardian()).toMatchObject({ name: 'Greta Lind', endAskedBy: 'Jonas Weil' });
      await as('greta').mutation(api.agreements.answer, { ask: { kind: 'end' }, agree });
    }
    expect(await guardian()).toBeNull();
    const viewId = await open('jonas');
    expect(await as('jonas').query(api.activity.view, { viewId })).toMatchObject({ state: { is: 'open' } });
  });

  test('when that person has left, records stay closed until someone else is named', async () => {
    const { as, personId, withGuardian } = await companyWithRides();
    await withGuardian();
    await as('jonas').mutation(api.people.update, { personId: await personId('greta'), status: 'suspended' });
    const record = { personId: await personId('mira'), reason: 'Wrong refund' };
    await expect(as('jonas').mutation(api.activity.openRecord, record)).rejects.toThrow('not active here');
    await expect(as('jonas').mutation(api.settings.askToEndGuardian, {})).rejects.toThrow('nobody who could agree');
    await as('jonas').mutation(api.settings.nameGuardian, { personId: await personId('paul') });
    expect((await as('jonas').query(api.settings.get, {})).guardian).toMatchObject({ name: 'Paul Ziegler' });
  });
});
