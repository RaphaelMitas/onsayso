import { expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

test('pausing someone hands over what they run, to someone who knows it', async () => {
  const { as, personId, levelOf } = await newCompany();
  const tomasz = await personId('tomasz');
  const found = await as('jonas').query(api.people.leaving, { personId: tomasz });
  expect(found.tools.map(({ name, next }) => [name, next.name])).toEqual([
    ['Dock console', 'Ines Faro'],
    ['Warehouse stock', 'Jonas Weil'],
  ]);
  const handover = {
    tools: found.tools.map(({ id, next }) => ({ id, next: next.id })),
    groups: found.groups.map(({ id, next }) => ({ id, next: next.id })),
  };
  await as('jonas').mutation(api.people.pause, { personId: tomasz, handover });
  expect(await as('jonas').query(api.access.withoutOwner, {})).toEqual({ tools: [], groups: [] });
  const dock = await as('ines').query(api.tools.get, { slug: 'dock' });
  expect(dock).toMatchObject({ canManage: true, owner: { name: 'Ines Faro' } });
  const history = await as('ines').query(api.tools.history, { toolId: found.tools[0].id });
  expect(history[0].detail).toBe('Owner: Tomasz Brandt, now Ines Faro');
  await expect(levelOf('tomasz', 'dock')).rejects.toThrow('Sign in first');
});

test('a group goes to someone in it, and a stand-in comes first', async () => {
  const { t, as, personId } = await newCompany();
  const [mira, greta] = [await personId('mira'), await personId('greta')];
  const next = async () => (await as('jonas').query(api.people.leaving, { personId: mira })).groups[0].next.name;
  expect(await next()).toBe('Lena Okafor');
  await t.run(async (ctx) => await ctx.db.patch('people', mira, { standIn: { personId: greta, until: Date.now() } }));
  expect(await next()).toBe('Greta Lind');
});

test('what a paused person still runs is listed until someone takes it', async () => {
  const { as, personId } = await newCompany();
  const mira = await personId('mira');
  await as('jonas').mutation(api.people.update, { personId: mira, status: 'suspended' });
  const { tools, groups } = await as('jonas').query(api.access.withoutOwner, {});
  expect(tools).toEqual([]);
  expect(groups).toMatchObject([{ name: 'Refund crew', was: 'Mira Adler', next: { name: 'Lena Okafor' } }]);
  const handover = { tools: [], groups: [{ id: groups[0].id, next: groups[0].next.id }] };
  await expect(as('lena').mutation(api.access.giveOwners, { handover })).rejects.toThrow('Only admins');
  await as('jonas').mutation(api.access.giveOwners, { handover });
  expect((await as('jonas').query(api.access.withoutOwner, {})).groups).toEqual([]);
});

test('nothing is paused when the next person can’t take over', async () => {
  const { as, personId } = await newCompany();
  const [selin, noor] = [await personId('selin'), await personId('noor')];
  await as('jonas').mutation(api.people.update, { personId: noor, status: 'suspended' });
  const { tools } = await as('jonas').query(api.people.leaving, { personId: selin });
  const pause = async (next: typeof selin) =>
    await as('jonas').mutation(api.people.pause, {
      personId: selin,
      handover: { tools: tools.map(({ id }) => ({ id, next })), groups: [] },
    });
  await expect(pause(noor)).rejects.toThrow('Choose someone who is active');
  await expect(pause(selin)).rejects.toThrow('Choose someone else');
  expect((await as('selin').query(api.people.me, {}))?.name).toBe('Selin Kaya');
  await expect(
    as('mira').mutation(api.people.pause, { personId: selin, handover: { tools: [], groups: [] } }),
  ).rejects.toThrow('Only admins');
});
