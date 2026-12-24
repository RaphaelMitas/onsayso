import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

describe('requests', () => {
  test('opening for one person leaves the group closed', async () => {
    const { as, personId, levelOf, waitingRequest } = await newCompany();
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      decision: { type: 'open', subject: { type: 'person', id: await personId('mira') }, level: 'change' },
    });
    expect(await levelOf('mira', 'billing')).toBe('change');
    expect(await levelOf('lena', 'billing')).toBeNull();
  });

  test('opening for a group reaches people who join later', async () => {
    const { as, personId, groupId, levelOf, waitingRequest } = await newCompany();
    const crew = await groupId('Refund crew');
    await as('selin').mutation(api.requests.decide, {
      requestId: await waitingRequest(),
      decision: { type: 'open', subject: { type: 'group', id: crew }, level: 'change' },
    });
    const noor = await personId('noor');
    const preview = await as('mira').query(api.groups.previewAdd, { groupId: crew, personId: noor });
    expect(preview.gains.map((gain) => gain.slug).sort()).toEqual(['billing', 'dock']);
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
        decision: { type: 'open', subject: { type: 'group', id: await groupId('Hardware') }, level: 'look' },
      }),
    ).rejects.toThrow('Choose Mira Adler');
  });

  test('declining needs a note and shows it to the person', async () => {
    const { as, waitingRequest } = await newCompany();
    const requestId = await waitingRequest();
    const decline = (note: string) =>
      as('selin').mutation(api.requests.decide, { requestId, decision: { type: 'decline', note } });
    await expect(decline(' ')).rejects.toThrow('Say what Mira Adler should do instead');
    await decline('Send refunds to me for now.');
    const billing = (await as('mira').query(api.tools.home, {})).find((tool) => tool.slug === 'billing');
    expect(billing?.request).toMatchObject({ status: 'declined', note: 'Send refunds to me for now.' });
  });

  test('strangers cannot see or decide a request, and nobody decides twice', async () => {
    const { as, personId, waitingRequest } = await newCompany();
    const requestId = await waitingRequest();
    const mira = await personId('mira');
    const open = {
      requestId,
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
    const crew = await groupId('Refund crew');
    await expect(as('lena').mutation(api.groups.addMember, { groupId: crew, personId: noor })).rejects.toThrow(
      'Only the person who runs this group',
    );
    await expect(
      as('jonas').mutation(api.groups.addMember, { groupId: await groupId('Support'), personId: noor }),
    ).rejects.toThrow('company directory');
  });

  test('removing a group closes what it opened', async () => {
    const { as, groupId, levelOf } = await newCompany();
    await as('mira').mutation(api.groups.remove, { groupId: await groupId('Refund crew') });
    expect(await levelOf('mira', 'dock')).toBeNull();
    expect(await levelOf('omar', 'dock')).toBe('change');
  });
});
