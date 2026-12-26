import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompany } from './company';
import type { OutsideCall } from './outside';
import { stubOutside } from './outside';

type User = { id: string; email: string | null; name?: string; state?: string; department?: string };
type Group = { id: string; name: string; members: string[] };
type Directory = { id?: string; state?: string; users: User[]; groups: Group[] };

const PAGE = 2;

function paged({ query }: OutsideCall, items: { id: string }[]) {
  if (query.order !== 'asc') return { status: 400, body: { message: 'Pages need a stable order' } };
  const start = query.after ? items.findIndex((item) => item.id === query.after) + 1 : 0;
  const data = items.slice(start, start + PAGE);
  const hasMore = start + PAGE < items.length;
  return { body: { object: 'list', data, list_metadata: { before: null, after: hasMore ? data.at(-1)?.id : null } } };
}

function stubWorkOS(directories: Directory[], broken: Parameters<typeof stubOutside>[1] = {}) {
  const listed = directories.map(({ id, state = 'linked' }, index) => ({
    object: 'directory',
    id: id ?? `directory_${index}`,
    name: `Rackline ${index}`,
    state,
  }));
  const routes: Parameters<typeof stubOutside>[1] = { 'GET /directories': (call) => paged(call, listed) };
  directories.forEach(({ users, groups }, index) => {
    const { id: directoryId } = listed[index];
    routes[`GET /directories/${directoryId}/groups`] = (call) =>
      paged(
        call,
        groups.map(({ id, name }) => ({ object: 'directory_group', id, name, idp_id: `idp_${id}` })),
      );
    routes[`GET /directories/${directoryId}/users`] = (call) => {
      const members = groups.find((group) => group.id === call.query.group)?.members;
      const wanted = users.filter((user) => !call.query.group || members?.includes(user.id));
      return paged(
        call,
        wanted.map(({ id, email, name, state = 'active', department }) => ({
          object: 'directory_user',
          id,
          idp_id: `idp_${id}`,
          email: email ?? undefined,
          first_name: null,
          last_name: null,
          name,
          state,
          raw_attributes: {},
          custom_attributes: department ? { department_name: department } : {},
        })),
      );
    };
  });
  return stubOutside('https://api.workos.com', { ...routes, ...broken });
}

const keys = ['mira', 'selin', 'jonas', 'tomasz', 'noor', 'lena', 'karla', 'priya', 'ines', 'omar', 'greta', 'paul'];
const staff = (change: Record<string, Partial<User> | null> = {}): User[] =>
  keys.flatMap((key) => {
    const user = { id: `demo_${key}`, email: `${key}@rackline.example` };
    return change[key] === null ? [] : [{ ...user, ...change[key] }];
  });
const teams: Group[] = [
  { id: 'demo_support', name: 'Support', members: ['demo_mira', 'demo_lena', 'demo_karla'] },
  { id: 'demo_finance', name: 'Finance', members: ['demo_selin', 'demo_greta'] },
  { id: 'demo_hardware', name: 'Hardware', members: ['demo_tomasz', 'demo_ines', 'demo_omar'] },
  { id: 'demo_operations', name: 'Operations', members: ['demo_noor', 'demo_paul'] },
];

beforeEach(() => vi.stubEnv('WORKOS_API_KEY', 'sk_test_1'));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function realCompany() {
  const company = await newCompany();
  vi.stubEnv('DEMO_JWKS', undefined);
  const { t, as } = company;
  const person = async (email: string) =>
    await t.run(async (ctx) =>
      ctx.db
        .query('people')
        .withIndex('by_email', (q) => q.eq('email', email))
        .unique(),
    );
  const settings = async () => await t.run(async (ctx) => await ctx.db.query('settings').first());
  const membersOf = async (name: string) => {
    const id = await company.groupId(name);
    const group = await as('jonas').query(api.groups.get, { groupId: id });
    return group?.members.map((member) => member.name) ?? [];
  };
  const everything = async () =>
    await t.run(async (ctx) => ({
      people: await ctx.db.query('people').take(100),
      groups: await ctx.db.query('groups').take(100),
      memberships: await ctx.db.query('memberships').take(100),
      grants: await ctx.db.query('grants').take(100),
    }));
  const sync = async () => await as('jonas').action(api.directory.syncNow, {});
  return { ...company, person, settings, membersOf, everything, sync };
}

describe('people from the company directory', () => {
  test('an unchanged directory changes nothing', async () => {
    const { sync, everything, settings } = await realCompany();
    const { calls } = stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    const before = await everything();
    expect(await sync()).toEqual({ people: 12, groups: 4 });
    expect(await everything()).toEqual(before);
    expect(await settings()).toMatchObject({ directorySyncedAt: expect.any(Number) });
    expect(calls[0].headers.get('authorization')).toBe('Bearer sk_test_1');
  });

  test('new people arrive, and someone who signed in before is matched once by email', async () => {
    const { t, sync, person, membersOf } = await realCompany();
    await t.run(async (ctx) => {
      const early = { name: 'Early', status: 'active' as const, isAdmin: false };
      await ctx.db.insert('people', { ...early, subject: 'early', email: 'early@rackline.example' });
      await ctx.db.insert('people', { ...early, subject: 'guest', email: 'guest@rackline.example' });
    });
    const users = [
      ...staff(),
      { id: 'u_early', email: 'Early@Rackline.example', name: 'Early Bird', department: 'Support' },
      { id: 'u_new', email: 'new@rackline.example', name: 'New Person' },
      { id: 'u_nomail', email: null, name: 'Printer' },
      { id: 'u_old', email: 'old@rackline.example', state: 'inactive' },
    ];
    const groups = [{ ...teams[0], members: [...teams[0].members, 'u_early', 'u_new', 'u_old'] }, ...teams.slice(1)];
    stubWorkOS([{ users, groups }]);
    await sync();
    expect(await person('early@rackline.example')).toMatchObject({
      subject: 'early',
      directoryUserId: 'u_early',
      name: 'Early Bird',
      team: 'Support',
    });
    expect(await person('new@rackline.example')).toMatchObject({ status: 'active', isAdmin: false });
    expect(await person('old@rackline.example')).toBeNull();
    expect((await person('guest@rackline.example'))?.directoryUserId).toBeUndefined();
    expect(await membersOf('Support')).toEqual(['Early Bird', 'Karla Voss', 'Lena Okafor', 'Mira Adler', 'New Person']);
  });

  test('whoever leaves is paused without agent keys, and the same entry brings them back', async () => {
    const { t, as, sync, person, membersOf, levelOf } = await realCompany();
    await as('mira').action(api.agentKeys.create, { name: 'Claude' });
    stubWorkOS([{ users: staff({ mira: null, lena: { state: 'inactive' } }), groups: teams }]);
    await sync();
    expect(await person('mira@rackline.example')).toMatchObject({ status: 'suspended' });
    expect(await person('lena@rackline.example')).toMatchObject({ status: 'suspended' });
    expect(await membersOf('Support')).toEqual(['Karla Voss']);
    await expect(as('mira').query(api.tools.home, {})).rejects.toThrow('Sign in first');
    expect(await t.run(async (ctx) => (await ctx.db.query('agentKeys').first())?.revoked)).toBe(true);
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    expect(await person('mira@rackline.example')).toMatchObject({ status: 'active', subject: 'mira' });
    expect(await membersOf('Support')).toEqual(['Karla Voss', 'Lena Okafor', 'Mira Adler']);
    expect(await levelOf('mira', 'dock')).toBe('look');
  });

  test('whoever comes back finds requests answered that were opened meanwhile', async () => {
    const { as, sync, toolId } = await realCompany();
    stubWorkOS([{ users: staff({ mira: null }), groups: teams }]);
    await sync();
    await as('selin').mutation(api.grants.set, {
      toolId: await toolId('billing'),
      subject: { type: 'everyone' },
      level: 'change',
    });
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    expect(await as('mira').query(api.activity.opened, {})).toMatchObject([{ kind: 'opened', by: 'Selin Kaya' }]);
  });

  test('a new entry with the email of someone who left starts from nothing', async () => {
    const { t, as, sync, person, personId, toolId, membersOf } = await realCompany();
    const former = await personId('selin');
    await as('jonas').mutation(api.people.update, { personId: former, isAdmin: true });
    await as('jonas').mutation(api.grants.set, {
      toolId: await toolId('stock'),
      subject: { type: 'person', id: former },
      level: 'change',
    });
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    stubWorkOS([{ users: staff({ selin: null }), groups: teams }]);
    await sync();
    stubWorkOS([{ users: staff({ selin: { id: 'demo_other_selin', name: 'Selin Kurt' } }), groups: teams }]);
    await sync();
    const newcomer = await person('selin@rackline.example');
    expect(newcomer).toMatchObject({ name: 'Selin Kurt', status: 'active', isAdmin: false });
    expect(newcomer?.subject).toBeUndefined();
    expect(newcomer?._id).not.toBe(former);
    const before = await t.run(async (ctx) => await ctx.db.get('people', former));
    expect(before).toMatchObject({ name: 'Selin Kaya', status: 'suspended', isAdmin: false });
    expect(before?.subject).toBeUndefined();
    const { rows } = await as('tomasz').query(api.tools.whoCanUse, { toolId: await toolId('stock') });
    expect(rows.map((row) => row.name)).not.toContain('Selin Kurt');
    expect(await membersOf('Finance')).toEqual(['Greta Lind']);
  });

  test('people keep everything when the company moves to another directory that fills slowly', async () => {
    const { t, as, sync, personId, toolId, levelOf } = await realCompany();
    await as('jonas').mutation(api.people.update, { personId: await personId('karla'), status: 'suspended' });
    await as('tomasz').mutation(api.grants.set, {
      toolId: await toolId('stock'),
      subject: { type: 'person', id: await personId('noor') },
      level: 'change',
    });
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    const rows = async () =>
      await t.run(async (ctx) =>
        (await ctx.db.query('people').take(100)).map(({ _id, subject, email, status, isAdmin }) => {
          return { _id, subject, email, status, isAdmin };
        }),
      );
    const before = await rows();
    const moved = staff().map((user) => ({ ...user, id: `new_${user.id}` }));
    const support = { id: 'new_support', name: 'Support', members: ['new_demo_mira'] };
    stubWorkOS([{ id: 'directory_new', users: moved.slice(0, 1), groups: [support] }]);
    await sync();
    expect((await rows()).filter(({ status }) => status === 'active')).toHaveLength(2);
    stubWorkOS([{ id: 'directory_new', users: moved, groups: [support] }]);
    await sync();
    expect(await rows()).toEqual(before);
    expect(await levelOf('noor', 'stock')).toBe('change');
  });

  test('an email that comes back is someone new, also when the former person was paused by hand', async () => {
    const { t, as, sync, person, personId } = await realCompany();
    const former = await personId('mira');
    await as('mira').action(api.agentKeys.create, { name: 'Claude' });
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    await as('jonas').mutation(api.people.update, { personId: former, status: 'suspended' });
    stubWorkOS([{ users: staff({ mira: null }), groups: teams }]);
    await sync();
    stubWorkOS([{ users: staff({ mira: { id: 'demo_other_mira', name: 'Mira Berg' } }), groups: teams }]);
    await sync();
    expect(await person('mira@rackline.example')).toMatchObject({ name: 'Mira Berg', status: 'active' });
    expect(await t.run(async (ctx) => await ctx.db.get('people', former))).toMatchObject({
      name: 'Mira Adler',
      status: 'suspended',
    });
    expect(await t.run(async (ctx) => (await ctx.db.query('agentKeys').first())?.revoked)).toBe(true);
  });

  test('the email of someone who left goes to a colleague who has it now', async () => {
    const { t, sync, person, personId } = await realCompany();
    const [former, colleague] = [await personId('mira'), await personId('noor')];
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    stubWorkOS([{ users: staff({ mira: null }), groups: teams }]);
    await sync();
    stubWorkOS([{ users: staff({ mira: null, noor: { email: 'mira@rackline.example' } }), groups: teams }]);
    await sync();
    expect((await person('mira@rackline.example'))?._id).toBe(colleague);
    expect((await t.run(async (ctx) => await ctx.db.get('people', former)))?.subject).toBeUndefined();
  });

  test('nobody new takes over the only admin', async () => {
    const { sync, person, personId, settings, membersOf } = await realCompany();
    const jonas = await personId('jonas');
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    const groups = [{ ...teams[0], members: ['demo_other_jonas'] }, ...teams.slice(1)];
    stubWorkOS([{ users: staff({ jonas: { id: 'demo_other_jonas', name: 'Jonas Berg' } }), groups }]);
    await sync();
    expect(await person('jonas@rackline.example')).toMatchObject({ _id: jonas, name: 'Jonas Weil', subject: 'jonas' });
    expect(await membersOf('Support')).toEqual([]);
    expect((await settings())?.directoryError).toContain('Make someone else an admin');
  });

  test('someone an admin paused by hand stays paused', async () => {
    const { as, personId, sync, person } = await realCompany();
    await as('jonas').mutation(api.people.update, { personId: await personId('mira'), status: 'suspended' });
    for (const users of [staff(), staff({ mira: null }), staff()]) {
      stubWorkOS([{ users, groups: teams }]);
      await sync();
      expect((await person('mira@rackline.example'))?.status).toBe('suspended');
    }
  });

  test('the only admin is kept and reported', async () => {
    const { sync, person, settings } = await realCompany();
    stubWorkOS([{ users: staff({ jonas: null }), groups: teams }]);
    await sync();
    expect((await person('jonas@rackline.example'))?.status).toBe('active');
    expect((await settings())?.directoryError).toContain('Jonas Weil left the company directory but is the only admin');
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    expect((await settings())?.directoryError).toBeUndefined();
  });

  test('a new email never takes over somebody else', async () => {
    const { sync, person } = await realCompany();
    const moved = staff({ mira: { email: 'lena@rackline.example' }, noor: { email: 'noor.haddad@rackline.example' } });
    const twin = { id: 'u_twin', email: 'selin@rackline.example' };
    stubWorkOS([
      { users: moved, groups: teams },
      { users: [twin], groups: [] },
    ]);
    await sync();
    expect((await person('mira@rackline.example'))?.directoryUserId).toBe('demo_mira');
    expect((await person('lena@rackline.example'))?.directoryUserId).toBe('demo_lena');
    expect((await person('noor.haddad@rackline.example'))?.directoryUserId).toBe('demo_noor');
    expect((await person('selin@rackline.example'))?.directoryUserId).toBe('demo_selin');
  });
});

describe('groups from the company directory', () => {
  test('a group that comes back opens again what it opened before', async () => {
    const { sync, levelOf, groupId } = await realCompany();
    const support = await groupId('Support');
    stubWorkOS([{ users: staff(), groups: teams.slice(1) }]);
    await sync();
    await sync();
    expect(await levelOf('mira', 'rider')).toBeNull();
    stubWorkOS([{ users: staff(), groups: teams }]);
    await sync();
    expect(await levelOf('mira', 'rider')).toBe('change');
    expect(await groupId('Support')).toBe(support);
  });

  test('joining a group in the directory answers the request for its tools', async () => {
    const { as, toolId, sync } = await realCompany();
    const request = { toolId: await toolId('billing'), level: 'look' as const, reason: 'Checking' };
    const requestId = await as('noor').mutation(api.requests.make, request);
    const finance = { ...teams[1], members: [...teams[1].members, 'demo_noor'] };
    stubWorkOS([{ users: staff(), groups: [teams[0], finance, ...teams.slice(2)] }]);
    await sync();
    expect(await as('noor').query(api.requests.get, { requestId })).toMatchObject({
      status: 'approved',
      decidedBy: 'Selin Kaya',
      openedFor: { name: 'Finance' },
    });
  });

  test('a renamed group keeps its access, a removed one closes it, a namesake gets nothing', async () => {
    const { sync, levelOf, groupId, membersOf } = await realCompany();
    expect(await levelOf('mira', 'rider')).toBe('change');
    expect(await levelOf('greta', 'billing')).toBe('change');
    const groups = [
      { ...teams[0], name: 'Customer care' },
      { id: 'g_other', name: 'Finance', members: ['demo_greta'] },
      ...teams.slice(2),
    ];
    stubWorkOS([{ users: staff(), groups }]);
    await sync();
    expect(await membersOf('Customer care')).toHaveLength(3);
    expect(await levelOf('mira', 'rider')).toBe('change');
    expect(await membersOf('Finance')).toEqual(['Greta Lind']);
    expect(await levelOf('greta', 'billing')).toBeNull();
    expect(await groupId('Refund crew')).toBeTruthy();
    expect(await membersOf('Refund crew')).toHaveLength(4);
  });
});

test('admins see the state of the directory', async () => {
  const { t, as, sync } = await realCompany();
  const state = async () => (await as('jonas').query(api.settings.get, {})).connected.directory;
  expect(await state()).toBe('none');
  stubWorkOS([{ users: staff(), groups: teams }]);
  await sync();
  expect(await state()).toBe('connected');
  await t.mutation(internal.directory.note, { applied: null, problem: 'WorkOS did not accept the key' });
  expect(await state()).toBe('problem');
  vi.stubEnv('DEMO_JWKS', '{"keys":[]}');
  expect(await state()).toBe('sample');
});

test('who joined and left a group is written down, but not one line per person on the first update', async () => {
  const { as, sync } = await realCompany();
  stubWorkOS([{ users: staff(), groups: teams.slice(0, 1) }]);
  await sync();
  stubWorkOS([{ users: staff(), groups: [{ ...teams[0], members: ['demo_mira', 'demo_noor'] }] }]);
  await sync();
  const all = { from: 0, to: Number.MAX_SAFE_INTEGER, words: '', page: 'all' as const };
  const { rows } = await as('jonas').query(api.changes.list, all);
  const details = rows.map(({ detail }) => detail);
  expect(details.filter((detail) => /says the company directory/.test(detail)).sort()).toEqual([
    'Karla Voss left Support, says the company directory',
    'Lena Okafor left Support, says the company directory',
    'Noor Haddad joined Support, says the company directory',
  ]);
  expect(details).toContain('First update from the company directory: 12 people and 1 group');
});

describe('when the directory cannot be trusted', () => {
  test('no people at all is a problem even when everyone here is paused already', async () => {
    const { t, sync, settings } = await realCompany();
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('people').take(100)) {
        const isJonas = (await ctx.db.get('people', _id))?.subject === 'jonas';
        await ctx.db.patch('people', _id, isJonas ? { directoryUserId: undefined } : { status: 'suspended' });
      }
      for (const { _id } of await ctx.db.query('groups').take(100)) {
        await ctx.db.patch('groups', _id, { externalId: undefined });
      }
    });
    stubWorkOS([{ users: [], groups: [] }]);
    await expect(sync()).rejects.toThrow('suddenly has no people');
    expect((await settings())?.directoryFailingSince).toEqual(expect.any(Number));
  });

  test.each([
    ['is suddenly empty', [{ users: [], groups: [] }], 'empty or not connected'],
    ['was disconnected', [{ state: 'unlinked', users: staff(), groups: teams }], 'empty or not connected'],
    ['is gone', [], 'no longer has your company directory'],
    ['has no groups', [{ users: staff({ mira: null }), groups: [] }], 'suddenly has no groups'],
  ])('nothing changes when it %s', async (_, directories, words) => {
    const { sync, everything, settings } = await realCompany();
    stubWorkOS(directories);
    const before = await everything();
    await expect(sync()).rejects.toThrow(words);
    expect(await everything()).toEqual(before);
    expect((await settings())?.directoryError).toContain('Nothing was changed');
    expect((await settings())?.directorySyncedAt).toBeUndefined();
  });

  test('one page that fails to load stops everything', async () => {
    const { t, everything, settings } = await realCompany();
    const users = staff({ mira: null });
    stubWorkOS([{ users, groups: teams }], {
      'GET /directories/directory_0/users': (call) =>
        call.query.group === 'demo_operations' ? { status: 500, body: {} } : paged(call, users),
    });
    const before = await everything();
    await expect(t.action(internal.directory.sync, {})).rejects.toThrow('Could not load the whole company directory');
    expect(await everything()).toEqual(before);
    expect((await settings())?.directoryError).toContain('Nothing was changed');
  });

  test('without a directory the scheduled run stays quiet and forgets an old problem', async () => {
    const { t, settings } = await realCompany();
    await t.mutation(internal.directory.note, { applied: null, problem: 'WorkOS did not accept the key' });
    await t.run(async (ctx) => {
      for (const person of await ctx.db.query('people').take(100)) {
        await ctx.db.patch('people', person._id, { directoryUserId: undefined });
      }
      for (const group of await ctx.db.query('groups').take(100)) {
        await ctx.db.patch('groups', group._id, { externalId: undefined });
      }
    });
    stubWorkOS([]);
    await t.action(internal.directory.sync, {});
    expect((await settings())?.directoryError).toBeUndefined();
  });

  test('demo data, a missing key and other people never start a sync', async () => {
    const { t, as } = await newCompany();
    const { calls } = stubWorkOS([{ users: [], groups: [] }]);
    await t.action(internal.directory.sync, {});
    await expect(as('jonas').action(api.directory.syncNow, {})).rejects.toThrow('no company directory');
    vi.stubEnv('DEMO_JWKS', undefined);
    await expect(as('mira').action(api.directory.syncNow, {})).rejects.toThrow('Only admins');
    vi.stubEnv('WORKOS_API_KEY', undefined);
    await t.action(internal.directory.sync, {});
    await expect(as('jonas').action(api.directory.syncNow, {})).rejects.toThrow('not set up yet');
    expect(calls).toHaveLength(0);
  });
});
