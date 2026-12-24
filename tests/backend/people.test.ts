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
