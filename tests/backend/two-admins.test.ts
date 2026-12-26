import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/convex/_generated/api';
import { newCompany } from './company';
import { stubOutside } from './outside';

const NOT_FOR_YOURSELF = "can't open a tool for yourself";

async function twoAdmins() {
  const company = await newCompany();
  const { as, personId, toolId } = company;
  await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
  const billing = await toolId('billing');
  const newGroup = async (name: string, isIn: boolean, members: string[]) => {
    const id = await as('jonas').mutation(api.groups.create, { name, isIn });
    const personIds = await Promise.all(members.map(personId));
    await as('jonas').mutation(api.groups.addMembers, { groupId: id, personIds });
    return { type: 'group' as const, id };
  };
  const open = async (
    subject: { type: 'everyone' } | Awaited<ReturnType<typeof newGroup>>,
    level: 'look' | 'change' = 'look',
  ) => await as('jonas').mutation(api.grants.set, { toolId: billing, subject, level });
  const rows = async () => (await as('selin').query(api.tools.whoCanUse, { toolId: billing })).rows;
  const history = async () =>
    (await as('selin').query(api.tools.history, { toolId: billing })).map(({ detail }) => detail);
  return { ...company, billing, newGroup, open, rows, history };
}

describe('an admin who gets a tool too, while another admin exists', () => {
  test('may open it for everyone, and it is marked and written down', async () => {
    const { open, rows, history, levelOf } = await twoAdmins();
    await open({ type: 'everyone' });
    expect(await levelOf('jonas', 'billing')).toBe('look');
    expect((await rows()).filter((row) => row.selfApproved).map((row) => row.name)).toEqual(['Everyone']);
    expect(await history()).toContain('Jonas Weil opened this for everyone and got it too: look things up');
  });

  test('may open it for a group of three they are in, but not for two', async () => {
    const { as, newGroup, open, levelOf, personId, history } = await twoAdmins();
    const two = await newGroup('Just us', true, ['noor']);
    await expect(open(two)).rejects.toThrow(NOT_FOR_YOURSELF);
    await as('jonas').mutation(api.groups.addMembers, { groupId: two.id, personIds: [await personId('paul')] });
    await open(two);
    expect(await levelOf('jonas', 'billing')).toBe('look');
    expect(await history()).toContain('Jonas Weil opened this for Just us and got it too: look things up');
  });

  test('paused people do not count as company', async () => {
    const { as, newGroup, open, personId } = await twoAdmins();
    const group = await newGroup('Three', true, ['noor', 'paul']);
    await as('jonas').mutation(api.people.update, { personId: await personId('paul'), status: 'suspended' });
    await expect(open(group)).rejects.toThrow(NOT_FOR_YOURSELF);
  });

  test('nor do invited people who never signed in', async () => {
    const { as, newGroup, open } = await twoAdmins();
    const group = await newGroup('Three', true, ['noor']);
    const people = ['a', 'b'].map((name) => ({ name, email: `${name}@partner.example` }));
    await as('jonas').mutation(api.people.inviteMany, { people, groupIds: [group.id] });
    await expect(open(group)).rejects.toThrow(NOT_FOR_YOURSELF);
  });

  test('cannot empty the group afterwards and keep the tool alone', async () => {
    const { as, newGroup, open, personId, levelOf } = await twoAdmins();
    const group = await newGroup('Three', true, ['noor', 'paul']);
    await open(group);
    const remove = async (key: string) =>
      await as('jonas').mutation(api.groups.removeMember, { groupId: group.id, personId: await personId(key) });
    await expect(remove('noor')).rejects.toThrow("you can't empty it");
    await remove('jonas');
    await remove('noor');
    expect(await levelOf('jonas', 'billing')).toBeNull();
  });

  test('cannot join a group that opens more for them, nor take themselves along with others', async () => {
    const { as, newGroup, open, personId } = await twoAdmins();
    const group = await newGroup('Others', false, ['noor', 'paul', 'karla']);
    await open(group);
    const add = async (...keys: string[]) =>
      await as('jonas').mutation(api.groups.addMembers, {
        groupId: group.id,
        personIds: await Promise.all(keys.map(personId)),
      });
    await expect(add('jonas')).rejects.toThrow(NOT_FOR_YOURSELF);
    await expect(add('jonas', 'greta', 'omar')).rejects.toThrow(NOT_FOR_YOURSELF);
    await add('greta');
  });

  test('a directory group they are in follows the same rule', async () => {
    const { t, as, newGroup, open, personId, groupId, levelOf, history } = await twoAdmins();
    const group = await newGroup('Others', false, ['noor']);
    await open(group);
    const include = async (name: string) =>
      await as('jonas').mutation(api.groups.includeGroup, {
        groupId: group.id,
        includedId: await groupId(name),
        include: true,
      });
    const jonas = await personId('jonas');
    const small = await t.run(async (ctx) => {
      const id = await ctx.db.insert('groups', { name: 'IT', source: 'directory', status: 'active' });
      await ctx.db.insert('memberships', { groupId: id, personId: jonas });
      return id;
    });
    await expect(include('IT')).rejects.toThrow(NOT_FOR_YOURSELF);
    const others = [await personId('omar'), await personId('ines')];
    await t.run(async (ctx) => {
      for (const id of others) await ctx.db.insert('memberships', { groupId: small, personId: id });
    });
    await include('IT');
    expect(await levelOf('jonas', 'billing')).toBe('look');
    expect(await history()).toContain('Jonas Weil added people to Others and got this too: look things up');
  });

  test('an owner who is no admin still may not', async () => {
    const { as, billing, groupId } = await twoAdmins();
    const finance = { type: 'group' as const, id: await groupId('Finance') };
    await as('jonas').mutation(api.grants.set, { toolId: billing, subject: finance, level: null });
    const change = { toolId: billing, subject: { type: 'everyone' as const }, level: 'look' as const };
    await expect(as('selin').mutation(api.grants.set, change)).rejects.toThrow(NOT_FOR_YOURSELF);
  });

  test('the preview says beforehand what will happen', async () => {
    const { as, billing, newGroup, personId } = await twoAdmins();
    const preview = async (
      subject:
        | { type: 'everyone' }
        | Awaited<ReturnType<typeof newGroup>>
        | { type: 'person'; id: Awaited<ReturnType<typeof personId>> },
    ) => (await as('jonas').query(api.grants.preview, { toolId: billing, subject, level: 'look' })).forYou;
    expect(await preview({ type: 'everyone' })).toBe('shared');
    expect(await preview(await newGroup('Us', true, ['noor']))).toBe('refused');
    expect(await preview({ type: 'person', id: await personId('jonas') })).toBe('refused');
    expect(await preview({ type: 'person', id: await personId('noor') })).toBeNull();
  });
});

describe('telling the others', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('RESEND_API_KEY', 're_1');
    vi.stubEnv('EMAIL_FROM', 'Rackline tools <tools@rackline.example>');
    vi.stubEnv('APP_URL', 'https://tools.rackline.example');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test('the owner and the other admins read about it', async () => {
    const { calls } = stubOutside('https://api.resend.com', {
      'POST /emails': () => ({ status: 200, body: { id: 'email_1' } }),
    });
    const { t, open } = await twoAdmins();
    await open({ type: 'everyone' });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const sent = calls.map(({ body }) => ({ to: body?.to, subject: body?.subject }));
    const subject = 'Jonas Weil opened Billing admin for others and got it too';
    expect(sent).toContainEqual({ to: ['selin@rackline.example'], subject });
    expect(sent).toContainEqual({ to: ['priya@rackline.example'], subject });
  });
});

describe('running a group is not being in it', () => {
  test('admins start outside, others inside, and both can choose', async () => {
    const { as, levelOf } = await newCompany();
    const members = async (key: string, args: { name: string; isIn?: boolean }) => {
      const id = await as(key).mutation(api.groups.create, args);
      return (await as(key).query(api.groups.get, { groupId: id }))?.members.length;
    };
    expect(await members('jonas', { name: 'A' })).toBe(0);
    expect(await members('jonas', { name: 'B', isIn: true })).toBe(1);
    expect(await members('mira', { name: 'C' })).toBe(1);
    expect(await members('mira', { name: 'D', isIn: false })).toBe(0);
    expect(await levelOf('jonas', 'dock')).toBeNull();
  });

  test('whoever runs it can leave, loses what it opens, and still runs it', async () => {
    const { as, groupId, personId, levelOf } = await newCompany();
    const crew = await groupId('Refund crew');
    await as('mira').mutation(api.groups.removeMember, { groupId: crew, personId: await personId('mira') });
    expect(await levelOf('mira', 'dock')).toBeNull();
    expect((await as('mira').query(api.groups.get, { groupId: crew }))?.canManage).toBe(true);
    await expect(
      as('mira').mutation(api.groups.addMember, { groupId: crew, personId: await personId('mira') }),
    ).rejects.toThrow(NOT_FOR_YOURSELF);
  });

  test('someone outside can take it over', async () => {
    const { as, groupId, personId } = await newCompany();
    const crew = await groupId('Refund crew');
    await as('mira').mutation(api.groups.update, { groupId: crew, managerId: await personId('noor') });
    const group = await as('noor').query(api.groups.get, { groupId: crew });
    expect(group).toMatchObject({ canManage: true, manager: { name: 'Noor Haddad' } });
    expect(group?.members.map(({ name }) => name)).not.toContain('Noor Haddad');
  });

  test('leaving one way says so when another way is left', async () => {
    const { as, groupId, personId } = await newCompany();
    const crew = await groupId('Refund crew');
    const included = { groupId: crew, includedId: await groupId('Support'), include: true };
    await as('mira').mutation(api.groups.includeGroup, included);
    const remove = async (key: string) =>
      await as('mira').mutation(api.groups.removeMember, { groupId: crew, personId: await personId(key) });
    expect(await remove('lena')).toEqual({ stillThrough: 'Support' });
    expect(await remove('omar')).toEqual({ stillThrough: null });
  });
});
