import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

const firstPage = { numItems: 20, cursor: null };

describe('named record', () => {
  test('an admin needs a reason, and the person sees it', async () => {
    const { as, personId } = await newCompany();
    const mira = await personId('mira');
    await expect(as('selin').mutation(api.activity.openRecord, { personId: mira, reason: 'Curious' })).rejects.toThrow(
      'Only admins',
    );
    await expect(as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: '' })).rejects.toThrow(
      'Say why',
    );
    const viewId = await as('jonas').mutation(api.activity.openRecord, { personId: mira, reason: 'Wrong refund' });
    const record = await as('jonas').query(api.activity.record, { viewId, paginationOpts: firstPage });
    expect(record.page).toHaveLength(3);
    const [seen] = await as('mira').query(api.activity.viewsOfMe, {});
    expect(seen).toMatchObject({ viewer: 'Jonas Weil', reason: 'Wrong refund' });
  });

  test('a view belongs to the admin who opened it', async () => {
    const { as, personId } = await newCompany();
    const viewId = await as('jonas').mutation(api.activity.openRecord, {
      personId: await personId('mira'),
      reason: 'Wrong refund',
    });
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    expect(await as('priya').query(api.activity.view, { viewId })).toBeNull();
  });
});

describe('usage', () => {
  const month = new Date().toISOString().slice(0, 7);

  test('who sees numbers follows the setting', async () => {
    const { as } = await newCompany();
    const seen = async (key: string) =>
      (await as(key).query(api.usage.month, { month })).tools.map((tool) => tool.slug).sort();
    expect(await seen('selin')).toEqual(['billing']);
    expect(await seen('mira')).toEqual([]);
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'admins' });
    expect(await seen('selin')).toEqual([]);
    await as('jonas').mutation(api.settings.update, { usageVisibility: 'everyone' });
    expect(await seen('mira')).toHaveLength(5);
  });

  test('tools with fewer than five people show no numbers', async () => {
    const { as } = await newCompany();
    const { tools } = await as('jonas').query(api.usage.month, { month });
    expect(tools.find((tool) => tool.slug === 'dock')).toMatchObject({ hidden: true, uses: null, through: [] });
    expect(tools.find((tool) => tool.slug === 'billing')).toMatchObject({ hidden: false, uses: 486 });
  });
});
