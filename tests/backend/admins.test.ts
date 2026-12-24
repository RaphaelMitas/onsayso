import { expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

test('people who are signed in can see whom to ask, strangers cannot', async () => {
  const { t, as, personId } = await newCompany();
  const selin = await personId('selin');
  await as('jonas').mutation(api.people.update, { personId: selin, isAdmin: true });
  expect((await as('noor').query(api.admins.names, {})).sort()).toEqual(['Jonas Weil', 'Selin Kaya']);
  await expect(t.query(api.admins.names, {})).rejects.toThrow('Sign in first.');
});
