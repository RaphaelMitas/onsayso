import { expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

test('an owner sees how many can change and look, and who is behind a group', async () => {
  const { as, toolId } = await newCompany();
  const { counts, rows } = await as('tomasz').query(api.tools.whoCanUse, { toolId: await toolId('dock') });
  expect(counts).toEqual({ change: 3, look: 2 });
  const crew = rows.find(({ name }) => name === 'Refund crew');
  if (!crew) throw new Error('No Refund crew');
  const names = (await as('tomasz').query(api.access.through, { grantId: crew.grantId })).map(({ name }) => name);
  expect(names).toEqual(['Ines Faro', 'Lena Okafor', 'Mira Adler', 'Omar Nasser']);
  await expect(as('selin').query(api.access.through, { grantId: crew.grantId })).rejects.toThrow('Only the owner');
});

test('one person is explained, with and without access', async () => {
  const { as, toolId, personId } = await newCompany();
  const dock = await toolId('dock');
  const check = async (key: string) =>
    await as('tomasz').query(api.access.check, { toolId: dock, personId: await personId(key) });
  const omar = await check('omar');
  expect(omar.level).toBe('change');
  expect(omar.reasons.map(({ name }) => name).sort()).toEqual(['Hardware', 'Refund crew']);
  expect(await check('noor')).toMatchObject({ level: null, reasons: [], isPaused: false });
  const mira = await personId('mira');
  await expect(as('selin').query(api.access.check, { toolId: dock, personId: mira })).rejects.toThrow('Only the owner');
});

test('the list to download has one line for every way in, and when it began', async () => {
  const { as, toolId, groupId, personId } = await newCompany();
  const before = Date.now();
  const crew = await groupId('Refund crew');
  await as('mira').mutation(api.groups.addMember, { groupId: crew, personId: await personId('noor') });
  const rows = await as('tomasz').query(api.access.everyPath, { toolId: await toolId('dock') });
  expect(rows.filter(({ name }) => name === 'Omar Nasser').map(({ through }) => through)).toEqual([
    'Hardware',
    'Refund crew',
  ]);
  const noor = rows.find(({ name }) => name === 'Noor Haddad');
  expect(noor).toMatchObject({ level: 'look', through: 'Refund crew', email: 'noor@rackline.example' });
  expect(noor?.since).toBeGreaterThanOrEqual(before);
});

test('people are found by email, team and words in any order', async () => {
  const { as, personId } = await newCompany();
  const find = async (text: string) =>
    (await as('mira').query(api.people.search, { text })).map(({ name }) => name).sort();
  expect(await find('kaya selin')).toEqual(['Selin Kaya']);
  expect(await find('noor@rackline')).toEqual(['Noor Haddad']);
  expect(await find('finance')).toEqual(['Greta Lind', 'Selin Kaya']);
  expect(await find('selin haddad')).toEqual([]);
  await as('jonas').mutation(api.people.update, { personId: await personId('noor'), status: 'suspended' });
  expect(await find('noor')).toEqual([]);
});

test('a name finds the groups the person is in', async () => {
  const { as, groupId } = await newCompany();
  const found = await as('noor').query(api.groups.holding, { text: 'omar' });
  expect(found.map(({ groupId: id }) => id).sort()).toEqual(
    [await groupId('Hardware'), await groupId('Refund crew')].sort(),
  );
  expect(found[0].names).toEqual(['Omar Nasser']);
});
