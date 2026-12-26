import { describe, expect, test } from 'vitest';
import { heldWords } from '@/components/overview/heldWords';
import { api } from '@/convex/_generated/api';
import { lessonOf } from '@/convex/lib/nextStep';
import { newCompanyWithAgents } from './agent';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };

async function companyWithPilot() {
  const company = await newCompanyWithAgents();
  const { t, as, groupId, toolId } = company;
  const crew = await groupId('Dock help');
  const [billing, dock] = [await toolId('billing'), await toolId('dock')];
  const start = async (key: string, toolIds: (typeof billing)[], level: 'look' | 'change' = 'look') =>
    await as(key).mutation(api.pilots.start, { groupId: crew, toolIds, level });
  const running = async () => await as('jonas').query(api.pilots.running, { now: Date.now() + 1000 });
  const end = async (args: { decision: 'goOn' | 'change' | 'stop'; close?: boolean; words?: string }) =>
    await as('jonas').mutation(api.pilots.end, { close: true, words: 'It saves an hour a week.', ...args });
  const levelOfCrew = async (id: typeof billing) =>
    await t.run(async (ctx) => {
      const grant = await ctx.db
        .query('grants')
        .withIndex('by_tool', (q) => q.eq('toolId', id).eq('subject', { type: 'group', id: crew }))
        .unique();
      return grant?.level ?? null;
    });
  const everyoneJoins = async () =>
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('memberships').take(100)) await ctx.db.delete('memberships', _id);
      for (const { _id: personId } of await ctx.db.query('people').take(20)) {
        await ctx.db.insert('memberships', { groupId: crew, personId });
      }
    });
  return { ...company, crew, billing, dock, start, running, end, levelOfCrew, everyoneJoins };
}

describe('starting a pilot', () => {
  test('is for admins, with one to three tools, one at a time, and opens what is missing', async () => {
    const { start, running, billing, dock, levelOfCrew } = await companyWithPilot();
    await expect(start('selin', [dock])).rejects.toThrow('Only admins');
    await expect(start('jonas', [])).rejects.toThrow('Choose one to 3');
    await start('jonas', [dock, billing]);
    await expect(start('jonas', [dock])).rejects.toThrow('running already');
    expect(await levelOfCrew(billing)).toBe('look');
    expect(await running()).toMatchObject({
      groupName: 'Dock help',
      people: 4,
      days: 1,
      isOver: false,
      joined: null,
      changes: null,
      wouldClose: [{ slug: 'billing', before: null, people: 4 }],
    });
  });

  test('says what is open already, to everyone or through something else, and opens nothing twice', async () => {
    const { as, start, running, toolId, billing, dock, crew, personId, levelOfCrew } = await companyWithPilot();
    await as('selin').mutation(api.grants.set, {
      toolId: billing,
      subject: { type: 'person', id: await personId('mira') },
      level: 'change',
    });
    await expect(as('selin').query(api.pilots.choices, { groupId: crew })).rejects.toThrow('Only admins');
    const tools = await as('jonas').query(api.pilots.choices, { groupId: crew });
    expect(tools.map(({ slug }) => slug)).not.toContain('stock');
    const words = (slug: string, wanted: 'look' | 'change') => {
      const tool = tools.find((each) => each.slug === slug);
      return tool && heldWords(tool, 4, wanted);
    };
    expect(words('tickets', 'look')).toBe(
      'Already open to everyone: look up and change. The pilot does not limit that.',
    );
    expect(words('billing', 'look')).toBe(
      'Already open for 1 of 4 people: look up and change. The pilot does not limit that.',
    );
    expect(words('dock', 'change')).toBe(
      'Already open for 2 of 4 people: look up and change. Already open for 2 of 4 people: look up only. The pilot does not limit that.',
    );
    expect(heldWords({ everyone: null, change: 0, look: 4 }, 4, 'change')).toBe(
      'Already open for this whole group: look up only.',
    );
    expect(heldWords({ everyone: null, change: 0, look: 0 }, 4, 'look')).toBeNull();
    const tickets = await toolId('tickets');
    await start('jonas', [tickets, dock, billing]);
    expect(await levelOfCrew(tickets)).toBeNull();
    expect((await running())?.wouldClose).toEqual([
      { slug: 'billing', name: 'Billing admin', before: null, people: 3 },
    ]);
  });
});

describe('the numbers of a pilot', () => {
  test('are only about its group and its tools', async () => {
    const { t, start, running, agentOf, waitingCheck, as, everyoneJoins, runScheduled, billing } =
      await companyWithPilot();
    await everyoneJoins();
    await start('jonas', [billing], 'change');
    for (const key of ['mira', 'selin', 'tomasz', 'noor']) {
      await (await agentOf(key)).call('billing_find_payment', { ride: '88213' });
    }
    const paul = await agentOf('paul');
    await paul.call('tickets_create_ticket', { title: 'Dock 3 offline' });
    await runScheduled();
    expect((await running())?.joined).toBeNull();
    await paul.call('billing_create_refund', refund);
    const { id } = await waitingCheck('paul');
    await as('paul').mutation(api.checks.decide, { checkId: id, go: true, remember: false });
    await runScheduled();
    await runScheduled();
    expect((await running())?.joined).toEqual({ count: 5, total: 12, isAtLeast: false });
    expect((await running())?.changes).toBeNull();
    const counted = await t.run(
      async (ctx) =>
        await ctx.db
          .query('counts')
          .withIndex('by_month', (q) => q.eq('month', 'pilot').eq('key', 'change.confirmed'))
          .unique(),
    );
    expect(counted?.count).toBe(1);
  });

  test('decide what the last three months advise while it runs', async () => {
    const { as, t, start, end, everyoneJoins, dock } = await companyWithPilot();
    const report = async (days = 0) =>
      await as('jonas').query(api.report.quarter, {
        latest: new Date().toISOString().slice(0, 7),
        now: Date.now() + days * 24 * 60 * 60_000,
      });
    await everyoneJoins();
    await start('jonas', [dock]);
    expect((await report())?.next).toContain('too few of the people in the pilot group');
    await t.run(async (ctx) => await ctx.db.insert('counts', { month: 'pilot', key: 'people.agent', count: 6 }));
    expect((await report())?.next).toContain('at least half of the people in the pilot group');
    expect((await report())?.pilot).toEqual({ people: 12, days: 1 });
    expect((await report(31))?.next).toContain('go on, change something or stop');
    await end({ decision: 'goOn' });
    const after = await report();
    expect(after?.pilot).toBeNull();
    expect(after?.lastPilot).toMatchObject({ decision: 'goOn', words: 'It saves an hour a week.', people: 12 });
    expect(JSON.stringify(after)).not.toContain('Dock help');
  });
});

describe('ending a pilot', () => {
  test('with stop or change something is what the board reads until a new pilot starts', async () => {
    const { as, t, start, end, dock } = await companyWithPilot();
    const next = async () =>
      (
        await as('jonas').query(api.report.quarter, {
          latest: new Date().toISOString().slice(0, 7),
          now: Date.now() + 1000,
        })
      )?.next;
    const latest = async () => (await as('jonas').query(api.overview.week, { now: Date.now(), since: 0 })).finished[0];
    expect(await next()).not.toContain('last pilot ended');
    await start('jonas', [dock]);
    await end({ decision: 'stop' });
    const stopped = 'The last pilot ended with: stop. Solve that before you open more.';
    expect(await next()).toBe(stopped);
    expect(lessonOf(await latest())).toBe(stopped);
    const pilot = await latest();
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('pilots').take(10)) {
        await ctx.db.patch('pilots', _id, { endedAt: pilot.endedAt - (_id === pilot.id ? 200 : 300) * 86_400_000 });
      }
    });
    expect(await next()).toBe(stopped);
    await start('jonas', [dock]);
    expect(await next()).not.toContain('last pilot ended');
    await end({ decision: 'change' });
    expect(await next()).toContain('ended with: change something');
    await start('jonas', [dock]);
    await end({ decision: 'goOn' });
    expect(await next()).not.toContain('last pilot ended');
    expect(lessonOf(await latest())).toBeNull();
  });

  test('shows how long a request took before, in the words of the company', async () => {
    const { as, start, running, end, dock } = await companyWithPilot();
    await as('jonas').mutation(api.report.saveStatement, { about: 'requestTimeBefore', text: 'a week, by email' });
    await start('jonas', [dock]);
    expect((await running())?.before).toBe('a week, by email');
    const pilotId = await end({ decision: 'goOn' });
    expect((await as('jonas').query(api.pilots.finished, { pilotId }))?.before).toBe('a week, by email');
  });

  test('leaves access alone that its owner raised or set again since', async () => {
    const { as, start, end, running, billing, dock, crew, levelOfCrew } = await companyWithPilot();
    const subject = { type: 'group' as const, id: crew };
    await as('tomasz').mutation(api.grants.set, { toolId: dock, subject, level: null });
    await start('jonas', [billing, dock]);
    await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: 'change' });
    for (const level of ['change', 'look'] as const) {
      await as('tomasz').mutation(api.grants.set, { toolId: dock, subject, level });
    }
    expect((await running())?.wouldClose).toEqual([]);
    const pilotId = await end({ decision: 'stop' });
    expect([await levelOfCrew(billing), await levelOfCrew(dock)]).toEqual(['change', 'look']);
    expect((await as('jonas').query(api.pilots.finished, { pilotId }))?.closed).toEqual([]);
  });

  test('stop closes only what the pilot opened, as it was before', async () => {
    const company = await companyWithPilot();
    const { as, start, end, billing, dock, levelOfCrew, levelOf, crew } = company;
    await start('jonas', [billing, dock], 'change');
    const rider = await company.toolId('rider');
    await as('jonas').mutation(api.grants.set, {
      toolId: rider,
      subject: { type: 'group', id: crew },
      level: 'look',
    });
    expect([await levelOfCrew(billing), await levelOfCrew(dock)]).toEqual(['change', 'change']);
    await as('jonas').mutation(api.tools.update, { toolId: dock, status: 'paused' });
    const pilotId = await end({ decision: 'stop' });
    expect([await levelOfCrew(billing), await levelOfCrew(dock), await levelOfCrew(rider)]).toEqual([
      null,
      'look',
      'look',
    ]);
    expect(await levelOf('mira', 'rider')).toBe('change');
    expect(await as('jonas').query(api.pilots.finished, { pilotId })).toMatchObject({
      decision: 'stop',
      closed: ['Billing admin', 'Dock console'],
      endedBy: 'Jonas Weil',
    });
  });

  test('leaves an opening alone that someone made again after closing the one of the pilot', async () => {
    const { as, start, end, billing, crew, levelOfCrew } = await companyWithPilot();
    await start('jonas', [billing]);
    const subject = { type: 'group' as const, id: crew };
    await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: null });
    await as('selin').mutation(api.grants.set, { toolId: billing, subject, level: 'look' });
    await end({ decision: 'stop' });
    expect(await levelOfCrew(billing)).toBe('look');
  });

  test('needs a sentence, closes nothing when it goes on, and stays readable for admins', async () => {
    const { t, as, start, end, running, billing, levelOfCrew } = await companyWithPilot();
    await start('jonas', [billing]);
    await expect(end({ decision: 'goOn', words: ' ' })).rejects.toThrow('Say why');
    const pilotId = await end({ decision: 'goOn' });
    expect(await levelOfCrew(billing)).toBe('look');
    expect(await running()).toBeNull();
    await expect(end({ decision: 'goOn' })).rejects.toThrow('already ended');
    await expect(as('selin').query(api.pilots.finished, { pilotId })).rejects.toThrow('Only admins');
    const { finished } = await as('jonas').query(api.overview.week, { now: Date.now(), since: 0 });
    expect(finished[0]).toMatchObject({ id: pilotId, groupName: 'Dock help', decision: 'goOn' });
    const left = await t.run(
      async (ctx) =>
        await ctx.db
          .query('monthSeen')
          .withIndex('by_month', (q) => q.eq('month', 'pilot'))
          .take(10),
    );
    expect(left).toEqual([]);
  });
});
