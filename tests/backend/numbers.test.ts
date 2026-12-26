import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { monthBefore } from '@/convex/lib/months';
import { newCompanyWithAgents } from './agent';
import { newCompany } from './company';

const DAY = 24 * 60 * 60_000;
const month = new Date().toISOString().slice(0, 7);
const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };

type Company = Awaited<ReturnType<typeof newCompany>>;

const countIn = async ({ t }: Pick<Company, 't'>, key: string) =>
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query('counts')
      .withIndex('by_month', (q) => q.eq('month', month).eq('key', key))
      .unique();
    return row?.count ?? 0;
  });

const emptyCounts = async ({ t }: Pick<Company, 't'>) =>
  await t.run(async (ctx) => {
    for (const { _id } of await ctx.db.query('counts').take(500)) await ctx.db.delete('counts', _id);
    for (const { _id } of await ctx.db.query('monthSeen').take(500)) await ctx.db.delete('monthSeen', _id);
  });

const setCount = async ({ t }: Pick<Company, 't'>, key: string, count: number) =>
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query('counts')
      .withIndex('by_month', (q) => q.eq('month', month).eq('key', key))
      .unique();
    if (row) await ctx.db.patch('counts', row._id, { count });
    else await ctx.db.insert('counts', { month, key, count });
  });

const reportFor = async ({ as }: Pick<Company, 'as'>, key: string) =>
  await as(key).query(api.report.quarter, { latest: month, now: Date.now() });

describe('what is counted', () => {
  test('a person counts once a month, however often and through however many tools', async () => {
    const company = await newCompanyWithAgents();
    await emptyCounts(company);
    const selin = await company.agentOf('selin');
    await selin.call('billing_find_payment', { ride: '88213' });
    await company.runScheduled();
    await selin.call('billing_find_payment', { ride: '88190' });
    await selin.call('tickets_find_tickets');
    await company.runScheduled();
    expect(await countIn(company, 'people.agent')).toBe(1);
    expect(await countIn(company, 'people.use')).toBe(1);
    const jonas = await company.agentOf('jonas');
    await jonas.call('tickets_find_tickets');
    await company.runScheduled();
    await company.runScheduled();
    expect(await countIn(company, 'people.agent')).toBe(2);
    expect(await countIn(company, 'people.change')).toBe(0);
  });

  test('each change by an AI app ends in exactly one count, and looking things up in none', async () => {
    const company = await newCompanyWithAgents();
    await emptyCounts(company);
    const { as, agentOf, waitingCheck, runScheduled } = company;
    const selin = await agentOf('selin');
    const decide = async (go: boolean) => {
      await selin.call('billing_create_refund', refund);
      const { id } = await waitingCheck('selin');
      await as('selin').mutation(api.checks.decide, { checkId: id, go, remember: false });
      await runScheduled();
    };
    await decide(false);
    await decide(true);
    await selin.call('tickets_create_ticket', { title: 'Dock 3 offline' });
    await selin.call('billing_find_payment', { ride: '88213' });
    const mira = await agentOf('mira');
    await mira.call('billing_create_refund', refund);
    await mira.call('billing_find_payment', { ride: '88213' });
    await runScheduled();
    const counts = await Promise.all(
      ['stopped', 'confirmed', 'direct', 'refused', 'expired'].map((ending) => countIn(company, `change.${ending}`)),
    );
    expect(counts).toEqual([1, 1, 1, 1, 0]);
    expect(await countIn(company, 'people.change')).toBe(2);
  });

  test('last month’s list of who did what is deleted, the numbers stay', async () => {
    const { t, personId } = await newCompany();
    const mira = await personId('mira');
    await t.run(async (ctx) => {
      await ctx.db.insert('monthSeen', { month: monthBefore(month, 1), personId: mira, did: ['use'] });
    });
    await t.mutation(internal.cleanup.daily, {});
    const left = await t.run(async (ctx) => await ctx.db.query('monthSeen').take(100));
    expect(new Set(left.map((row) => row.month))).toEqual(new Set([month]));
    const counts = await t.run(
      async (ctx) =>
        await ctx.db
          .query('counts')
          .withIndex('by_month', (q) => q.eq('month', monthBefore(month, 1)))
          .take(100),
    );
    expect(counts.length).toBeGreaterThan(0);
    expect(counts.every((row) => Object.keys(row).sort().join() === '_creationTime,_id,count,key,month')).toBe(true);
  });
});

describe('time from asking to yes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 9, 14, 9));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('counts the time to the yes that stands, once', async () => {
    const { t, decide, personId, waitingRequest } = await newCompany();
    const count = async (key: string) =>
      await t.run(async (ctx) => {
        const rows = await ctx.db.query('counts').take(500);
        return rows.find((row) => row.month === '2026-10' && row.key === key)?.count ?? 0;
      });
    const before = { hour: await count('yes.60'), fourHours: await count('yes.240') };
    const requestId = await waitingRequest();
    const decision = {
      type: 'open' as const,
      subject: { type: 'person' as const, id: await personId('mira') },
      level: 'change' as const,
    };
    await vi.advanceTimersByTimeAsync(40 * 60_000);
    await decide('selin', requestId, decision);
    await t.run(async (ctx) => {
      await ctx.db.patch('requests', requestId, { status: 'waiting', decidedAt: undefined, decidedBy: undefined });
      for (const grant of await ctx.db.query('grants').take(100)) {
        if (grant.subject.type === 'person' && grant.subject.id === decision.subject.id) {
          await ctx.db.delete('grants', grant._id);
        }
      }
    });
    await vi.advanceTimersByTimeAsync(80 * 60_000);
    await decide('selin', requestId, decision);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(await count('yes.60')).toBe(before.hour);
    expect(await count('yes.240')).toBe(before.fourHours + 1);
  });
});

describe('the last three months', () => {
  test('follows the setting for numbers, and never names anyone', async () => {
    const company = await newCompany();
    const { as } = company;
    expect(await reportFor(company, 'selin')).toBeNull();
    const report = await reportFor(company, 'jonas');
    const text = JSON.stringify(report);
    for (const name of ['Mira', 'Selin', 'Jonas', 'Support', 'Finance', 'Billing']) expect(text).not.toContain(name);
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'everyone' });
    expect(await reportFor(company, 'mira')).toMatchObject({ canEdit: false, companyName: 'Rackline' });
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'admins' });
    expect(await reportFor(company, 'mira')).toBeNull();
  });

  test('adds up the months and finds the middle', async () => {
    const report = await reportFor(await newCompany(), 'jonas');
    expect(report?.months.map(({ people, uses }) => [people?.count, uses])).toEqual([
      [5, 560],
      [6, 1604],
      [7, 2392],
    ]);
    expect(report?.answered).toEqual({ minutes: 60, count: 28 });
    expect(report?.changes).toEqual({ confirmed: 88, direct: 326, stopped: 11, expired: 10, refused: 26 });
    expect(report?.people).toMatchObject({ month: monthBefore(month, 1), count: 6, total: 12, isAtLeast: false });
    expect(report?.tools).toEqual({ open: 5, withOwner: 5 });
  });

  test('hides what fewer than five people did, and the few who did not', async () => {
    const company = await newCompany();
    await setCount(company, 'people.agent', 4);
    await setCount(company, 'people.change', 4);
    const hidden = (await reportFor(company, 'jonas'))?.months[2];
    expect(hidden).toMatchObject({ people: null, uses: null, changes: null });
    await setCount(company, 'people.agent', 11);
    expect((await reportFor(company, 'jonas'))?.months[2].people).toEqual({ count: 7, total: 12, isAtLeast: true });
    const rest = await reportFor(company, 'jonas');
    expect(rest?.changes).toMatchObject({ confirmed: 40 });
  });

  test('the next step follows the numbers', async () => {
    const company = await newCompany();
    const { t, as, personId } = company;
    const next = async () => (await reportFor(company, 'jonas'))?.next;
    expect(await next()).toContain('at least half of the people with an account here');
    await setCount(company, 'yes.later', 60);
    expect(await next()).toContain('answers for them when they are away');
    await setCount(company, 'yes.later', 0);
    await setCount(company, 'change.stopped', 60);
    expect(await next()).toContain('one in four');
    const priya = await personId('priya');
    await as('jonas').mutation(api.people.update, { personId: priya, status: 'suspended' });
    expect(await next()).toContain('1 tool that has no active owner');
    await as('jonas').mutation(api.people.update, { personId: priya, status: 'active' });
    await emptyCounts(company);
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('usage').take(100)) await ctx.db.delete('usage', _id);
    });
    expect(await next()).toContain('Start with one group');
  });

  test('only an admin writes the company’s own statements, and the change is on record', async () => {
    const company = await newCompany();
    const { t, as } = company;
    await expect(as('selin').mutation(api.report.saveStatement, { about: 'monthlyCost', text: '€90' })).rejects.toThrow(
      'Only admins',
    );
    await as('jonas').mutation(api.report.saveStatement, { about: 'requestTimeBefore', text: ' a week ' });
    await as('jonas').mutation(api.report.saveStatement, { about: 'monthlyCost', text: '€90' });
    expect(await reportFor(company, 'jonas')).toMatchObject({
      before: 'a week',
      monthlyCost: '€90',
    });
    const event = await t.run(async (ctx) => await ctx.db.query('events').order('desc').first());
    expect(event).toMatchObject({ kind: 'settings.changed' });
    expect(event?.detail).toContain('now "€90"');
  });
});

describe('usage', () => {
  test('the total leaves out hidden tools, compares with the month before, and an owner gets only their own', async () => {
    const { as } = await newCompany();
    const all = await as('jonas').query(api.usage.month, { month });
    expect(all.total).toEqual({ uses: 2140 + 1312 + 486, before: 1620 + 1180 + 402 });
    expect(all.people).toEqual({ count: 7, total: 12, isAtLeast: true });
    expect(all.tools.find((tool) => tool.slug === 'tickets')?.people).toEqual({ count: 7, total: 12, isAtLeast: true });
    const own = await as('selin').query(api.usage.month, { month });
    expect(own).toMatchObject({ total: { uses: 486, before: 402 }, people: null });
    await expect(as('jonas').query(api.usage.month, { month: 'soon' })).rejects.toThrow('Choose a month');
  });

  test('an app with only a few uses is not named', async () => {
    const { t, as, toolId } = await newCompany();
    const billing = await toolId('billing');
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('usage')
        .withIndex('by_month', (q) => q.eq('month', month).eq('toolId', billing))
        .unique();
      if (row) await ctx.db.patch('usage', row._id, { uses: 488, agents: { ...row.agents, Zed: 2 } });
    });
    const usage = await as('jonas').query(api.usage.month, { month });
    const row = usage.tools.find((tool) => tool.slug === 'billing');
    expect(row?.uses).toBe(488);
    expect(row?.through.map(({ name }) => name)).toEqual(['Claude', 'Browser']);
  });
});

describe('what AI apps can change', () => {
  test('lists every changing action with who may and whether the check is enforced', async () => {
    const { as } = await newCompany();
    const list = await as('jonas').query(api.report.whatCanChange, {});
    expect(list?.tools.map(({ slug }) => slug)).toEqual(['billing', 'dock', 'rider', 'tickets', 'stock']);
    expect(list?.tools[0]).toMatchObject({
      people: 2,
      byName: 0,
      groups: [{ name: 'Finance', size: 2 }],
      actions: [{ title: 'Issue refunds', check: 'always' }],
    });
    expect(list?.tools[2]).toMatchObject({ people: 3, byName: 1, groups: [{ name: 'Support', size: 3 }] });
    expect(JSON.stringify(list)).not.toContain('Lena');
  });

  test('says how many switched the question off, from five people on', async () => {
    const { t, as, toolId } = await newCompany();
    const dock = await toolId('dock');
    const switchOff = async (from: number, to: number) =>
      await t.run(async (ctx) => {
        for (const { _id: personId } of (await ctx.db.query('people').take(to)).slice(from)) {
          const setting = { personId, toolId: dock, key: 'restart_dock', choice: 'run' as const };
          await ctx.db.insert('agentSettings', { ...setting, agent: 'Claude' });
          await ctx.db.insert('agentSettings', { ...setting, agent: 'Cursor' });
        }
      });
    await as('jonas').mutation(api.grants.set, { toolId: dock, subject: { type: 'everyone' }, level: 'change' });
    const restart = async () =>
      (await as('jonas').query(api.report.whatCanChange, {}))?.tools.find(({ slug }) => slug === 'dock')?.actions[0];
    await switchOff(0, 4);
    expect(await restart()).toMatchObject({ check: 'ask', switchedOff: null });
    await switchOff(4, 6);
    expect(await restart()).toMatchObject({ switchedOff: { count: 6, total: 12 } });
  });

  test('an owner sees their own tools, anyone else nothing', async () => {
    const { as } = await newCompany();
    const own = await as('selin').query(api.report.whatCanChange, {});
    expect(own?.tools.map(({ slug }) => slug)).toEqual(['billing']);
    expect(await as('mira').query(api.report.whatCanChange, {})).toBeNull();
  });
});

describe('this week', () => {
  const week = async ({ as }: Pick<Company, 'as'>, later = 0) =>
    await as('jonas').query(api.overview.week, { now: Date.now() + later, since: Date.now() + later - 7 * DAY });

  test('is for admins, and only the demo wish waits at the start', async () => {
    const company = await newCompany();
    await expect(company.as('selin').query(api.overview.week, { now: Date.now(), since: 0 })).rejects.toThrow(
      'Only admins',
    );
    expect((await week(company)).needs).toEqual({
      stuckRequests: 0,
      looping: [],
      tools: [],
      groups: [],
      invited: [],
      directory: null,
      wishes: 1,
      agentsPaused: null,
    });
  });

  test('collects everything that waits for an admin', async () => {
    const company = await newCompany();
    const { t, as, personId } = company;
    await as('jonas').mutation(api.people.invite, { name: 'Ana Silva', email: 'ana@rackline.example' });
    for (const key of ['selin', 'mira']) {
      await as('jonas').mutation(api.people.update, { personId: await personId(key), status: 'suspended' });
    }
    const lena = await personId('lena');
    await t.run(async (ctx) => {
      const settings = await ctx.db.query('settings').first();
      if (settings) await ctx.db.patch('settings', settings._id, { directoryError: 'The key is wrong.' });
      await ctx.db.insert('wishes', { text: 'A tool for maps', personId: lena, supporters: [], status: 'waiting' });
    });
    expect((await week(company)).needs).toMatchObject({
      stuckRequests: 1,
      tools: [{ slug: 'billing' }],
      groups: [{ name: 'Dock help' }],
      invited: [],
      directory: 'The key is wrong.',
      wishes: 2,
    });
    expect((await week(company, 4 * DAY)).needs.invited).toMatchObject([{ name: 'Ana Silva' }]);
  });

  test('tells about an app that looped, for a day', async () => {
    const company = await newCompany();
    const personId = await company.personId('mira');
    await company.t.run(async (ctx) => {
      await ctx.db.insert('events', { kind: 'agent.looped', personId, detail: 'Claude made far too many calls' });
    });
    expect((await week(company)).needs.looping).toMatchObject([
      { person: { name: 'Mira Adler' }, detail: 'Claude made far too many calls' },
    ]);
    expect((await week(company, 2 * DAY)).needs.looping).toEqual([]);
  });

  test('counts a paused tool without an active owner, on every page the same', async () => {
    const company = await newCompany();
    const { as, personId, toolId } = company;
    await as('jonas').mutation(api.tools.update, { toolId: await toolId('billing'), status: 'paused' });
    await as('jonas').mutation(api.people.update, { personId: await personId('selin'), status: 'suspended' });
    const slugs = (tools: { slug: string }[]) => tools.map(({ slug }) => slug);
    expect(slugs((await week(company)).needs.tools)).toEqual(['billing']);
    expect(slugs((await as('jonas').query(api.access.withoutOwner, {})).tools)).toEqual(['billing']);
    const report = await reportFor(company, 'jonas');
    expect(report?.tools).toEqual({ open: 4, withOwner: 4 });
    expect(report?.next).toContain('1 tool that has no active owner');
  });

  test('sums up the last seven days, without saying whose record was opened', async () => {
    const company = await newCompany();
    const { as, personId } = company;
    await as('jonas').mutation(api.activity.openRecord, { personId: await personId('mira'), reason: 'Wrong refund' });
    await as('jonas').mutation(api.groups.create, { name: 'Night shift' });
    const { changed } = await week(company);
    expect(changed.map(({ topic, count }) => [topic, count])).toEqual([
      ['groups', 1],
      ['records', 1],
      ['tools', 2],
      ['asked', 1],
    ]);
    expect(changed[1]).toMatchObject({ latest: null, person: null });
    const priya = await personId('priya');
    await as('jonas').mutation(api.people.update, { personId: priya, status: 'suspended' });
    expect((await week(company)).changed[0]).toMatchObject({ topic: 'people', person: 'Priya Nair' });
    expect((await week(company, 8 * DAY)).changed).toEqual([]);
  });
});
