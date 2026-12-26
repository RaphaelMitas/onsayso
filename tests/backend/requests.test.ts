import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

describe('requests', () => {
  test('opening for one person leaves the group closed', async () => {
    const { as, personId, levelOf, waitingRequest } = await newCompany();
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      seen: { level: 'change', version: 0 },
      decision: { type: 'open', subject: { type: 'person', id: await personId('mira') }, level: 'change' },
    });
    expect(await levelOf('mira', 'billing')).toBe('change');
    expect(await levelOf('lena', 'billing')).toBeNull();
  });

  test('opening for a group reaches people who join later', async () => {
    const { as, personId, groupId, levelOf, waitingRequest } = await newCompany();
    const crew = await groupId('Dock help');
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      seen: { level: 'change', version: 0 },
      decision: { type: 'open', subject: { type: 'group', id: crew }, level: 'change' },
    });
    const noor = await personId('noor');
    const preview = await as('mira').query(api.groups.previewJoin, { groupId: crew, personIds: [noor] });
    expect(preview.map((gain) => gain.slug).sort()).toEqual(['billing', 'dock']);
    await as('mira').mutation(api.groups.addMember, { groupId: crew, personId: noor });
    expect(await levelOf('noor', 'billing')).toBe('change');
    await as('mira').mutation(api.groups.removeMember, { groupId: crew, personId: noor });
    expect(await levelOf('noor', 'billing')).toBeNull();
  });

  test('the answer must be for the person who asked or one of their groups', async () => {
    const { as, groupId, waitingRequest } = await newCompany();
    await expect(
      as('selin').mutation(api.requests.decide, {
        requestId: await waitingRequest(),
        seen: { level: 'change', version: 0 },
        decision: { type: 'open', subject: { type: 'group', id: await groupId('Hardware') }, level: 'look' },
      }),
    ).rejects.toThrow('Choose Mira Adler');
  });

  test('an answer never takes away what a group already has', async () => {
    const { t, as, personId, toolId, groupId, levelOf } = await newCompany();
    const [dock, hardware, noor] = [await toolId('dock'), await groupId('Hardware'), await personId('noor')];
    const requestId = await as('noor').mutation(api.requests.make, { toolId: dock, level: 'look', reason: 'Checking' });
    await t.run(async (ctx) => await ctx.db.insert('memberships', { groupId: hardware, personId: noor }));
    await as('tomasz').mutation(api.requests.decide, {
      requestId,
      seen: { level: 'look', version: 0 },
      decision: { type: 'open', subject: { type: 'group', id: hardware }, level: 'look' },
    });
    expect(await levelOf('ines', 'dock')).toBe('change');
    expect((await as('noor').query(api.requests.get, { requestId }))?.openedLevel).toBe('change');
  });

  test.each(['directly', 'by joining a group', 'by adding their group to another'])(
    'access opened %s answers the waiting request',
    async (way) => {
      const { as, personId, toolId, groupId } = await newCompany();
      const [dock, crew, noor] = [await toolId('dock'), await groupId('Dock help'), await personId('noor')];
      const requestId = await as('noor').mutation(api.requests.make, {
        toolId: dock,
        level: 'look',
        reason: 'Checking',
      });
      if (way === 'directly') {
        const subject = { type: 'person' as const, id: noor };
        await as('jonas').mutation(api.grants.set, { toolId: dock, subject, level: 'change' });
      } else if (way === 'by joining a group') {
        await as('mira').mutation(api.groups.addMember, { groupId: crew, personId: noor });
      } else {
        const includedId = await groupId('Operations');
        await as('mira').mutation(api.groups.includeGroup, { groupId: crew, includedId, include: true });
      }
      expect(await as('noor').query(api.requests.get, { requestId })).toMatchObject({
        status: 'approved',
        decidedBy: way === 'directly' ? 'Jonas Weil' : 'Mira Adler',
      });
      expect((await as('tomasz').query(api.requests.counts, {})).yours).toBe(0);
    },
  );

  test('less than what was asked for keeps the request open', async () => {
    const { as, personId, toolId, waitingRequest } = await newCompany();
    const requestId = await waitingRequest();
    const subject = { type: 'person' as const, id: await personId('mira') };
    await as('selin').mutation(api.grants.set, { toolId: await toolId('billing'), subject, level: 'look' });
    expect((await as('mira').query(api.requests.get, { requestId }))?.status).toBe('waiting');
  });

  test('a request no owner can decide belongs to the admins from the start', async () => {
    const { as, personId, toolId } = await newCompany();
    const counts = async () => await as('jonas').query(api.requests.counts, {});
    expect(await counts()).toEqual({ yours: 0, others: 1 });
    const stock = { toolId: await toolId('stock'), subject: { type: 'person' as const, id: await personId('tomasz') } };
    await as('tomasz').mutation(api.grants.set, { ...stock, level: null });
    await as('tomasz').mutation(api.requests.make, { toolId: stock.toolId, level: 'look', reason: 'Counting' });
    expect(await counts()).toEqual({ yours: 1, others: 1 });
    await as('jonas').mutation(api.people.update, { personId: await personId('selin'), status: 'suspended' });
    expect(await counts()).toEqual({ yours: 2, others: 0 });
    const home = await as('mira').query(api.tools.home, {});
    expect(home.find((tool) => tool.slug === 'billing')?.request?.escalated).toBe(true);
    expect((await as('jonas').query(api.requests.inbox, {})).yours.map(({ escalated }) => escalated)).toEqual([
      true,
      true,
    ]);
  });

  test('nobody floods owners with requests', async () => {
    const { as, toolId } = await newCompany();
    const billing = await toolId('billing');
    const askAndWithdraw = async () => {
      const requestId = await as('noor').mutation(api.requests.make, { toolId: billing, level: 'look', reason: 'Hi' });
      await as('noor').mutation(api.requests.withdraw, { requestId });
    };
    for (let count = 0; count < 20; count += 1) await askAndWithdraw();
    await expect(askAndWithdraw()).rejects.toThrow('a lot of requests');
  });

  test.each([
    ['Send refunds to me for now.', 'Send refunds to me for now.'],
    [' ', null],
  ])('declining with the note "%s" shows it to the person', async (written, shown) => {
    const { as, decide, waitingRequest } = await newCompany();
    await decide('selin', await waitingRequest(), { type: 'decline', note: written });
    const billing = (await as('mira').query(api.tools.home, {})).find((tool) => tool.slug === 'billing');
    expect(billing?.request).toMatchObject({ status: 'declined', note: shown });
  });

  test('strangers cannot see or decide a request, and nobody decides twice', async () => {
    const { as, personId, waitingRequest } = await newCompany();
    const requestId = await waitingRequest();
    const mira = await personId('mira');
    const open = {
      requestId,
      seen: { level: 'change' as const, version: 0 },
      decision: { type: 'open' as const, subject: { type: 'person' as const, id: mira }, level: 'look' as const },
    };
    await expect(as('mira').mutation(api.requests.decide, open)).rejects.toThrow('Only the owner');
    await expect(as('tomasz').mutation(api.requests.decide, open)).rejects.toThrow('Only the owner');
    expect(await as('tomasz').query(api.requests.get, { requestId })).toBeNull();
    await as('jonas').mutation(api.requests.decide, open);
    await expect(as('selin').mutation(api.requests.decide, open)).rejects.toThrow('already decided');
  });

  test('asking twice keeps one request, and an open tool needs none', async () => {
    const { as, toolId } = await newCompany();
    const ask = async (slug: string) =>
      await as('mira').mutation(api.requests.make, { toolId: await toolId(slug), level: 'look', reason: 'Checking' });
    expect(await ask('billing')).toBe(await ask('billing'));
    expect((await as('selin').query(api.requests.inbox, {})).yours).toHaveLength(1);
    await expect(ask('tickets')).rejects.toThrow('already open');
  });
});

describe('groups', () => {
  test('only the person who runs a group or an admin changes it', async () => {
    const { as, personId, groupId } = await newCompany();
    const noor = await personId('noor');
    const crew = await groupId('Dock help');
    await expect(as('lena').mutation(api.groups.addMember, { groupId: crew, personId: noor })).rejects.toThrow(
      'Only the person who runs this group',
    );
    await expect(
      as('jonas').mutation(api.groups.addMember, { groupId: await groupId('Support'), personId: noor }),
    ).rejects.toThrow('company directory');
  });

  test('removing a group closes what it opened', async () => {
    const { as, groupId, levelOf } = await newCompany();
    await as('mira').mutation(api.groups.remove, { groupId: await groupId('Dock help') });
    expect(await levelOf('mira', 'dock')).toBeNull();
    expect(await levelOf('omar', 'dock')).toBe('change');
  });
});
