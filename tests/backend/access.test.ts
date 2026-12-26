import { describe, expect, test } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';

describe('who can use a tool', () => {
  test('access adds up from everyone, groups and the person', async () => {
    const { levelOf } = await newCompany();
    expect(await levelOf('mira', 'tickets')).toBe('change');
    expect(await levelOf('mira', 'rider')).toBe('change');
    expect(await levelOf('mira', 'dock')).toBe('look');
    expect(await levelOf('mira', 'billing')).toBeNull();
    expect(await levelOf('noor', 'rider')).toBeNull();
  });

  test('losing one path keeps the other', async () => {
    const { as, toolId, groupId, levelOf } = await newCompany();
    const dock = await toolId('dock');
    const crew = await groupId('Refund crew');
    expect(await levelOf('omar', 'dock')).toBe('change');
    await as('tomasz').mutation(api.grants.set, {
      toolId: dock,
      subject: { type: 'group', id: await groupId('Hardware') },
      level: null,
    });
    expect(await levelOf('omar', 'dock')).toBe('look');
    await as('tomasz').mutation(api.grants.set, { toolId: dock, subject: { type: 'group', id: crew }, level: null });
    expect(await levelOf('omar', 'dock')).toBeNull();
  });

  test('the preview counts who really loses access', async () => {
    const { as, toolId, groupId } = await newCompany();
    const preview = await as('tomasz').query(api.grants.preview, {
      toolId: await toolId('dock'),
      subject: { type: 'group', id: await groupId('Refund crew') },
      level: null,
    });
    expect(preview).toEqual({ size: 4, gain: 0, lose: 2, keep: 2, forYou: null });
  });

  test('paused people and paused tools open nothing', async () => {
    const { as, personId, toolId, levelOf } = await newCompany();
    await as('priya').mutation(api.tools.update, { toolId: await toolId('tickets'), status: 'paused' });
    expect(await levelOf('mira', 'tickets')).toBeNull();
    await as('jonas').mutation(api.people.update, { personId: await personId('mira'), status: 'suspended' });
    await expect(as('mira').query(api.tools.home, {})).rejects.toThrow('Sign in first');
  });

  test('a directory group inside a local group passes access on', async () => {
    const { as, groupId, levelOf } = await newCompany();
    expect(await levelOf('noor', 'dock')).toBeNull();
    const change = { groupId: await groupId('Refund crew'), includedId: await groupId('Operations') };
    await as('mira').mutation(api.groups.includeGroup, { ...change, include: true });
    expect(await levelOf('noor', 'dock')).toBe('look');
    await as('mira').mutation(api.groups.includeGroup, { ...change, include: false });
    expect(await levelOf('noor', 'dock')).toBeNull();
  });
});

describe('nobody opens a tool for themselves', () => {
  test('an owner cannot decide a request that would raise their own access', async () => {
    const { as, personId, toolId, groupId } = await newCompany();
    const billing = await toolId('billing');
    const selin = await personId('selin');
    await as('jonas').mutation(api.grants.set, {
      toolId: billing,
      subject: { type: 'group', id: await groupId('Finance') },
      level: null,
    });
    await expect(
      as('selin').mutation(api.grants.set, {
        toolId: billing,
        subject: { type: 'person', id: selin },
        level: 'change',
      }),
    ).rejects.toThrow("can't open a tool for yourself");
    await expect(
      as('selin').mutation(api.grants.set, { toolId: billing, subject: { type: 'everyone' }, level: 'look' }),
    ).rejects.toThrow("can't open a tool for yourself");
  });

  test('admins still see paused tools, so they can turn them on', async () => {
    const { as, toolId } = await newCompany();
    await as('priya').mutation(api.tools.update, { toolId: await toolId('tickets'), status: 'paused' });
    const seen = async (key: string) => (await as(key).query(api.tools.home, {})).map((tool) => tool.slug);
    expect(await seen('jonas')).toContain('tickets');
    expect(await seen('mira')).not.toContain('tickets');
  });

  test('one of two admins needs the other one, a single admin does not', async () => {
    const { as, personId, toolId, levelOf } = await newCompany();
    const grant = {
      toolId: await toolId('billing'),
      subject: { type: 'person' as const, id: await personId('jonas') },
      level: 'look' as const,
    };
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    await expect(as('jonas').mutation(api.grants.set, grant)).rejects.toThrow("can't open a tool for yourself");
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: false });
    await as('jonas').mutation(api.grants.set, grant);
    expect(await levelOf('jonas', 'billing')).toBe('look');
  });

  test('what the only admin opens for themselves is marked and written down', async () => {
    const { as, personId, toolId } = await newCompany();
    const billing = await toolId('billing');
    const open = (id: Awaited<ReturnType<typeof personId>>) =>
      as('jonas').mutation(api.grants.set, { toolId: billing, subject: { type: 'person', id }, level: 'look' });
    await open(await personId('noor'));
    await open(await personId('jonas'));
    const { rows } = await as('selin').query(api.tools.whoCanUse, { toolId: billing });
    expect(rows.filter((row) => row.selfApproved).map((row) => row.name)).toEqual(['Jonas Weil']);
    const history = await as('selin').query(api.tools.history, { toolId: billing });
    expect(history.map(({ detail }) => detail)).toContain(
      'Jonas Weil opened this for themselves, as the only admin: look things up',
    );
  });

  test('what the only admin gains by joining a group is written down at the tool', async () => {
    const { as, personId, groupId, toolId } = await newCompany();
    await as('jonas').mutation(api.groups.addMember, {
      groupId: await groupId('Refund crew'),
      personId: await personId('jonas'),
    });
    const history = await as('tomasz').query(api.tools.history, { toolId: await toolId('dock') });
    expect(history.map(({ detail }) => detail)).toContain(
      'Jonas Weil opened this for themselves through Refund crew, as the only admin: look things up',
    );
  });

  test('calling a change a look up needs change access', async () => {
    const { as, personId, toolId, groupId } = await newCompany();
    const billing = await toolId('billing');
    const refund = (await as('selin').query(api.tools.get, { slug: 'billing' }))?.actions.find(
      (action) => action.level === 'change',
    );
    if (!refund) throw new Error('No refund action');
    const lower = { actionId: refund.id, level: 'look' as const };
    const finance = { type: 'group' as const, id: await groupId('Finance') };
    await as('selin').mutation(api.grants.set, { toolId: billing, subject: finance, level: 'look' });
    await expect(as('selin').mutation(api.tools.updateAction, lower)).rejects.toThrow("can't open a tool for yourself");
    await as('jonas').mutation(api.grants.set, {
      toolId: billing,
      subject: { type: 'person', id: await personId('selin') },
      level: 'change',
    });
    await as('selin').mutation(api.tools.updateAction, lower);
    const [latest] = await as('selin').query(api.tools.history, { toolId: billing });
    expect(latest.detail).toBe('Moved "Issue refunds" from "look up and change things" to "look things up"');
  });

  test('pausing a tool is no way around it', async () => {
    const { as, personId, toolId, groupId } = await newCompany();
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    await as('jonas').mutation(api.tools.update, { toolId: await toolId('dock'), status: 'paused' });
    const join = { groupId: await groupId('Refund crew'), personId: await personId('jonas') };
    await expect(as('jonas').mutation(api.groups.addMember, join)).rejects.toThrow("can't open a tool for yourself");
  });

  test('lowering your own access is always allowed', async () => {
    const { as, toolId, groupId, levelOf } = await newCompany();
    await as('selin').mutation(api.grants.set, {
      toolId: await toolId('billing'),
      subject: { type: 'group', id: await groupId('Finance') },
      level: 'look',
    });
    expect(await levelOf('selin', 'billing')).toBe('look');
  });

  test('only owners and admins change who can use a tool', async () => {
    const { as, toolId } = await newCompany();
    const billing = await toolId('billing');
    const open = { toolId: billing, subject: { type: 'everyone' as const }, level: 'change' as const };
    await expect(as('mira').mutation(api.grants.set, open)).rejects.toThrow('Only the owner');
    await expect(as('tomasz').mutation(api.grants.set, open)).rejects.toThrow('Only the owner');
    await expect(as('mira').query(api.tools.whoCanUse, { toolId: billing })).rejects.toThrow('Only the owner');
    await expect(as('selin').query(api.people.list, {})).rejects.toThrow('Only admins');
  });

  test('the last admin stays an admin', async () => {
    const { as, personId } = await newCompany();
    const jonas = await personId('jonas');
    await expect(as('jonas').mutation(api.people.update, { personId: jonas, isAdmin: false })).rejects.toThrow(
      'Make someone else an admin first',
    );
  });
});

describe('sensitive tools', () => {
  test('a tool that refuses groups opens for single people only', async () => {
    const { as, personId, toolId, groupId, levelOf } = await newCompany();
    const stock = await toolId('stock');
    await expect(
      as('tomasz').mutation(api.grants.set, {
        toolId: stock,
        subject: { type: 'group', id: await groupId('Support') },
        level: 'look',
      }),
    ).rejects.toThrow('Add each person by name');
    await as('tomasz').mutation(api.grants.set, {
      toolId: stock,
      subject: { type: 'person', id: await personId('mira') },
      level: 'look',
    });
    expect(await levelOf('mira', 'stock')).toBe('look');
    await expect(
      as('selin').mutation(api.tools.update, { toolId: await toolId('billing'), allowGroups: false }),
    ).rejects.toThrow('Close this tool for groups');
  });
});
