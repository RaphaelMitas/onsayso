import { expect, test } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompany } from './company';

test('someone invited gets access before they sign in, and signing in links to it', async () => {
  const { t, as, toolId, levelOf } = await newCompany();
  const id = await as('jonas').mutation(api.people.invite, { email: ' Ada@Partner.example ', name: 'Ada Moreau' });
  const row = async () => (await as('jonas').query(api.people.list, {})).find((person) => person.id === id);
  expect(await row()).toMatchObject({ email: 'ada@partner.example', status: 'active', signedIn: false });
  await as('tomasz').mutation(api.grants.set, {
    toolId: await toolId('stock'),
    subject: { type: 'person', id },
    level: 'look',
  });
  const signIn = { subject: 'user_ada', email: 'ada@partner.example', name: 'Ada M' };
  expect(await t.mutation(internal.session.admit, signIn)).toBe(id);
  expect(await row()).toMatchObject({ name: 'Ada Moreau', signedIn: true, isAdmin: false });
  expect(await levelOf('user_ada', 'stock')).toBe('look');
});

test('only admins invite, with a real email that nobody has yet', async () => {
  const { as } = await newCompany();
  const invite = (key: string, email: string, name = 'Ada Moreau') =>
    as(key).mutation(api.people.invite, { email, name });
  await expect(invite('mira', 'ada@partner.example')).rejects.toThrow('Only admins');
  await expect(invite('jonas', 'ada')).rejects.toThrow('full email address');
  await expect(invite('jonas', 'ada@partner.example', ' ')).rejects.toThrow('Enter a name');
  await expect(invite('jonas', 'MIRA@rackline.example')).rejects.toThrow('Mira Adler already has this email');
});

test('resuming someone answers the requests that were opened meanwhile', async () => {
  const { as, personId, toolId, waitingRequest } = await newCompany();
  const [mira, requestId] = [await personId('mira'), await waitingRequest()];
  await as('jonas').mutation(api.people.update, { personId: mira, status: 'suspended' });
  await as('selin').mutation(api.grants.set, {
    toolId: await toolId('billing'),
    subject: { type: 'everyone' },
    level: 'change',
  });
  await as('jonas').mutation(api.people.update, { personId: mira, status: 'active' });
  expect(await as('mira').query(api.requests.get, { requestId })).toMatchObject({
    status: 'approved',
    decidedBy: 'Selin Kaya',
  });
});

test('a whole list is invited into groups at once, known people included', async () => {
  const { as, groupId, levelOf, t } = await newCompany();
  const crew = await groupId('Dock help');
  const people = [
    { name: 'Ada Moreau', email: 'ada@partner.example' },
    { name: 'Ben Ito', email: 'Ben@partner.example' },
    { name: 'Noor', email: 'noor@rackline.example' },
    { name: 'Lena, in it already', email: 'lena@rackline.example' },
  ];
  await expect(as('mira').mutation(api.people.inviteMany, { people, groupIds: [crew] })).rejects.toThrow('Only admins');
  expect(await as('jonas').mutation(api.people.inviteMany, { people, groupIds: [crew] })).toEqual({
    invited: 2,
    added: 1,
  });
  const members = (await as('jonas').query(api.groups.get, { groupId: crew }))?.members.map(({ name }) => name);
  expect(members).toEqual(expect.arrayContaining(['Ada Moreau', 'Ben Ito', 'Noor Haddad']));
  await t.mutation(internal.session.admit, { subject: 'user_ben', email: 'ben@partner.example', name: 'Ben' });
  expect(await levelOf('user_ben', 'dock')).toBe('look');
});

test('one wrong line keeps the whole list out, and directory groups stay as they are', async () => {
  const { as, groupId } = await newCompany();
  const ada = { name: 'Ada Moreau', email: 'ada@partner.example' };
  const invite = async (people: (typeof ada)[], groupIds: Awaited<ReturnType<typeof groupId>>[] = []) =>
    await as('jonas').mutation(api.people.inviteMany, { people, groupIds });
  await expect(invite([ada, { name: 'Ben', email: 'ben' }])).rejects.toThrow('full email address');
  await expect(invite([ada], [await groupId('Support')])).rejects.toThrow('can’t be changed here');
  expect(await as('jonas').query(api.people.known, { emails: [ada.email] })).toEqual([]);
});

test('a pasted list finds the people who are here, also for someone who runs a group, and says who is missing', async () => {
  const { as, personId } = await newCompany();
  await as('jonas').mutation(api.people.update, { personId: await personId('paul'), status: 'suspended' });
  const entries = ['LENA@rackline.example', 'noor haddad', 'Noor', 'paul@rackline.example', 'ada@partner.example'];
  const found = await as('mira').query(api.people.fromList, { entries });
  expect(found.people.map(({ name }) => name)).toEqual(['Lena Okafor', 'Noor Haddad']);
  expect(found.missing).toEqual(['Noor', 'paul@rackline.example', 'ada@partner.example']);
});

test('the list of people who never signed in has exactly the ones this week counts', async () => {
  const { t, as } = await newCompany();
  const invite = async (name: string) =>
    await as('jonas').mutation(api.people.invite, { name, email: `${name.toLowerCase()}@partner.example` });
  const [, , paused] = [await invite('Ben'), await invite('Ada'), await invite('Cem'), await invite('Dea')];
  await as('jonas').mutation(api.people.update, { personId: paused, status: 'suspended' });
  await t.mutation(internal.session.admit, { subject: 'user_dea', email: 'dea@partner.example', name: 'Dea' });
  const missing = async (days: number) => {
    const now = Date.now() + days * 24 * 60 * 60_000;
    const list = await as('jonas').query(api.people.notSignedIn, { now });
    const { needs } = await as('jonas').query(api.overview.week, { now, since: 0 });
    expect(new Set(needs.invited.map(({ id }) => id))).toEqual(new Set(list.map(({ id }) => id)));
    return list.map(({ email }) => email);
  };
  expect(await missing(2)).toEqual([]);
  expect(await missing(4)).toEqual(['ada@partner.example', 'ben@partner.example']);
  await expect(as('mira').query(api.people.notSignedIn, { now: 0 })).rejects.toThrow('Only admins');
});
