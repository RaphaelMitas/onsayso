import type { FunctionArgs } from 'convex/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { askWords, summaryOf } from '@/convex/lib/actionAdvice';
import { plainTitle } from '@/convex/lib/composioApi';
import { newCompany } from './company';
import type { OutsideCall } from './outside';
import { stubOutside } from './outside';

const page = (items: unknown[], next: string | null = null) => ({
  body: { items, next_cursor: next, total_pages: 1, current_page: 1, total_items: items.length },
});

const failure = (status: number, message: string) => ({
  status,
  body: { error: { message, code: 1, slug: 'Error', status, request_id: 'req_1' } },
});

const listedToolkit = (slug: string, more = {}) => ({
  slug,
  name: 'Linear',
  type: 'native',
  no_auth: false,
  meta: { description: 'Issues and projects', logo: 'https://logos.composio.dev/api/linear' },
  ...more,
});

const toolkit = (more = {}) => ({
  slug: 'linear',
  name: 'Linear',
  enabled: true,
  composio_managed_auth_schemes: ['OAUTH2'],
  auth_config_details: [],
  meta: { app_url: 'https://linear.app', description: 'Issues and projects', logo: '' },
  ...more,
});

const remoteTool = (slug: string, name: string, tags: string[], more = {}) => ({
  slug,
  name,
  description: `Technical words about ${name}`,
  human_description: `${name} in Linear`,
  toolkit: { slug: 'linear', name: 'Linear', logo: '' },
  input_parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  tags,
  ...more,
});

const tools = [
  remoteTool('LINEAR_SEARCH_ISSUES', 'Search Issues', ['readOnlyHint', 'idempotentHint']),
  remoteTool('LINEAR_CREATE_LINEAR_ISSUE', 'Create Linear Issue', ['createHint']),
  remoteTool('LINEAR_DELETE_LINEAR_ISSUE', 'LINEAR_DELETE_LINEAR_ISSUE', ['readOnlyHint', 'destructiveHint']),
  remoteTool('LINEAR_RUN_QUERY_OR_MUTATION', 'Run query or mutation', []),
];

const authConfig = { id: 'ac_1', status: 'ENABLED', is_composio_managed: true, toolkit: { slug: 'linear' } };

const activeAccount = (call: OutsideCall, more = {}) => ({
  id: 'ca_1',
  status: 'ACTIVE',
  is_disabled: false,
  user_id: call.query.user_ids,
  toolkit: { slug: 'linear' },
  auth_config: { id: 'ac_1', is_disabled: false },
  ...more,
});

const linear = {
  'GET /toolkits': () => page([listedToolkit('linear'), listedToolkit('hackernews', { no_auth: true })]),
  'GET /toolkits/linear': () => ({ body: toolkit() }),
  'GET /tools': ({ query }: OutsideCall) => (query.cursor ? page(tools.slice(2)) : page(tools.slice(0, 2), 'page2')),
  'GET /auth_configs': () => page([authConfig]),
  'POST /connected_accounts/link': () => ({
    status: 201,
    body: {
      link_token: 'lt_1',
      redirect_url: 'https://connect.composio.dev/link/lt_1',
      expires_at: '2027-01-01T00:00:00Z',
      connected_account_id: 'ca_1',
    },
  }),
  'GET /connected_accounts': (call: OutsideCall) => page([activeAccount(call)]),
  'DELETE /connected_accounts/ca_1': () => ({ body: { success: true, revoke_job_id: 'job_1' } }),
  'POST /tools/execute/LINEAR_SEARCH_ISSUES': () => ({
    body: { data: { issues: ['Dock 14'] }, error: null, successful: true, log_id: 'log_1' },
  }),
};

const stubComposio = (routes: Parameters<typeof stubOutside>[1] = {}) =>
  stubOutside('https://backend.composio.dev/api/v3.1', { ...linear, ...routes });

const choice = {
  app: 'linear',
  name: 'Linear',
  description: 'Issues',
  account: 'personal' as const,
  logInputs: false,
  actions: [
    { remoteName: 'LINEAR_SEARCH_ISSUES', level: 'look' as const, check: 'run' as const },
    { remoteName: 'LINEAR_CREATE_LINEAR_ISSUE', level: 'change' as const, check: 'ask' as const },
  ],
};

beforeEach(() => {
  vi.stubEnv('COMPOSIO_API_KEY', 'ak_secret');
  vi.stubEnv('APP_URL', 'https://tools.rackline.example/');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function companyWithLinear(account: 'personal' | 'shared' = 'personal') {
  const company = await newCompany();
  const { slug } = await company.as('jonas').action(api.cloud.addTool, { ...choice, account });
  const toolId = await company.toolId(slug);
  const open = async (key: string) =>
    await company.t.run(async (ctx) => {
      const [personId, openedBy] = [await company.personId(key), await company.personId('jonas')];
      await ctx.db.insert('grants', { toolId, subject: { type: 'person', id: personId }, level: 'look', openedBy });
    });
  const accounts = async () => await company.t.run(async (ctx) => await ctx.db.query('accounts').take(10));
  const run = async (key: string, input = '{"query":"dock"}') =>
    await company.t.action(internal.composio.run, {
      toolId,
      personId: await company.personId(key),
      remoteName: 'LINEAR_SEARCH_ISSUES',
      input,
    });
  const connect = async (key: string) => {
    await company.as(key).action(api.cloud.connectAccount, { toolId });
    return await company.as(key).action(api.cloud.confirmAccount, { toolId });
  };
  return { ...company, linear: toolId, open, accounts, run, connect };
}

async function savedTool({ t }: Awaited<ReturnType<typeof newCompany>>, toolId: Id<'tools'>) {
  return await t.run(async (ctx) => ({
    tool: await ctx.db.get('tools', toolId),
    actions: await ctx.db
      .query('actions')
      .withIndex('by_tool', (q) => q.eq('toolId', toolId))
      .take(50),
  }));
}

describe('choosing a cloud app', () => {
  test('without a key or without signing in there is nothing to search', async () => {
    const { t, as } = await newCompany();
    const { calls } = stubComposio();
    await expect(t.action(api.cloud.searchApps, { text: '' })).rejects.toThrow('Sign in first');
    vi.stubEnv('COMPOSIO_API_KEY', undefined);
    await expect(as('mira').action(api.cloud.searchApps, { text: '' })).rejects.toThrow(
      'Cloud apps are not set up yet. An admin has to add a Composio key.',
    );
    expect(calls).toHaveLength(0);
  });

  test('search lists apps that need an account', async () => {
    const { as } = await newCompany();
    const { calls } = stubComposio();
    const apps = await as('mira').action(api.cloud.searchApps, { text: ' lin ' });
    expect(apps).toEqual([
      {
        slug: 'linear',
        name: 'Linear',
        description: 'Issues and projects',
        logo: 'https://logos.composio.dev/api/linear',
      },
    ]);
    expect(calls[0].query).toMatchObject({ search: 'lin' });
    expect(calls[0].headers.get('x-api-key')).toBe('ak_secret');
  });

  test('an app is described in its first sentence', async () => {
    const { as } = await newCompany();
    const description = 'Linear plans projects. It has shortcuts, roadmaps and a GitHub integration.';
    stubComposio({ 'GET /toolkits': () => page([listedToolkit('linear', { meta: { description, logo: '' } })]) });
    const [app] = await as('mira').action(api.cloud.searchApps, { text: '' });
    expect(app.description).toBe('Linear plans projects.');
  });

  test('actions come from every page, and anything unclear counts as a change', async () => {
    const { as } = await newCompany();
    stubComposio();
    const actions = await as('mira').action(api.cloud.appActions, { app: 'linear' });
    expect(actions.map(({ title, level }) => [title, level])).toEqual([
      ['Create Linear issue', 'change'],
      ['Delete Linear issue', 'change'],
      ['Run query or mutation', 'change'],
      ['Search issues', 'look'],
    ]);
  });

  test('everyday actions are suggested, risky ones are marked and old ones are left out', async () => {
    const { as } = await newCompany();
    const old = remoteTool('LINEAR_GET_ALL_LINEAR_TEAMS', 'Get all teams', ['readOnlyHint'], { is_deprecated: true });
    stubComposio({ 'GET /tools': () => page([...tools, old]) });
    const actions = await as('mira').action(api.cloud.appActions, { app: 'linear' });
    expect(actions.map(({ title, isEveryday, risk }) => [title, isEveryday, risk])).toEqual([
      ['Create Linear issue', true, null],
      ['Delete Linear issue', false, 'destroys'],
      ['Run query or mutation', false, 'unlimited'],
      ['Search issues', true, null],
    ]);
  });

  test('people read one plain sentence, not the notes for agents', () => {
    expect(summaryOf('Tool to add a reaction to a comment. Use when you want to react.')).toBe(
      'Add a reaction to a comment.',
    );
    expect(summaryOf('This action allows you to add labels, e.g. Urgent. Use sparingly.')).toBe(
      'Add labels, e.g. Urgent.',
    );
    expect(summaryOf('Finds issues')).toBe('Finds issues');
    expect(summaryOf('Updates the `name` of a\n    group; use get_group first.')).toBe('Updates the name of a group');
  });

  test('an example request names no field', () => {
    expect(askWords('Retrieve pipeline stage by id')).toBe('Retrieve pipeline stage');
    expect(askWords('Partial update quote by quote id')).toBe('Partial update quote');
    expect(askWords('Search issues')).toBe('Search issues');
  });

  test('titles read like plain words', () => {
    const google = { slug: 'googlecalendar', name: 'Google Calendar' };
    expect(plainTitle({ name: 'GOOGLECALENDAR_FIND_FREE_SLOTS', toolkit: google })).toBe('Find free slots');
    expect(plainTitle({ name: 'List Google Calendar Events As PDF', toolkit: google })).toBe(
      'List Google Calendar events as PDF',
    );
  });

  test('a rejected key or an outage gives a plain sentence', async () => {
    const { as } = await newCompany();
    stubComposio({ 'GET /toolkits': () => failure(401, 'Invalid API key: ak_secret') });
    await expect(as('mira').action(api.cloud.searchApps, { text: '' })).rejects.toThrow('check the Composio key');
    stubComposio({ 'GET /toolkits': () => failure(500, 'Traceback') });
    await expect(as('mira').action(api.cloud.searchApps, { text: '' })).rejects.toThrow('cannot be reached right now');
  });
});

describe('adding a cloud app', () => {
  test('stays a draft until an admin turns it on, with the real schemas', async () => {
    const company = await newCompany();
    const { calls } = stubComposio();
    const { slug } = await company.as('mira').action(api.cloud.addTool, choice);
    expect(slug).toBe('linear');
    const { tool, actions } = await savedTool(company, await company.toolId(slug));
    expect(tool).toMatchObject({
      kind: 'cloud',
      status: 'draft',
      toolkit: 'linear',
      browser: 'own',
      webUrl: 'https://linear.app',
      ownerId: await company.personId('mira'),
    });
    expect(actions.map((action) => action.name)).toEqual(['create_linear_issue', 'search_issues']);
    expect(actions[1]).toMatchObject({ level: 'look', check: 'run', title: 'Search issues' });
    expect(JSON.parse(actions[1].inputSchema)).toEqual(tools[0].input_parameters);
    expect(await company.levelOf('mira', slug)).toBeNull();
    const toolId = await company.toolId(slug);
    await expect(company.as('mira').mutation(api.tools.update, { toolId, status: 'active' })).rejects.toThrow(
      'Only admins',
    );
    await company.as('jonas').mutation(api.tools.update, { toolId, status: 'active' });
    expect(await company.levelOf('mira', slug)).toBe('change');
    expect(calls.every((call) => call.route.startsWith('GET'))).toBe(true);
  });

  test('an admin adds it ready to use, a second one gets its own address', async () => {
    const { as, levelOf } = await newCompany();
    stubComposio();
    await as('jonas').action(api.cloud.addTool, choice);
    expect(await levelOf('jonas', 'linear')).toBe('change');
    expect(await as('jonas').action(api.cloud.addTool, choice)).toEqual({ slug: 'linear2', ownerHasAccess: true });
  });

  test('with two admins, a shared account opens nothing for the one who adds it', async () => {
    const { as, personId, levelOf } = await newCompany();
    stubComposio();
    await as('jonas').mutation(api.people.update, { personId: await personId('priya'), isAdmin: true });
    const added = await as('jonas').action(api.cloud.addTool, { ...choice, account: 'shared' });
    expect(added).toEqual({ slug: 'linear', ownerHasAccess: false });
    expect(await levelOf('jonas', 'linear')).toBeNull();
    expect((await as('jonas').action(api.cloud.addTool, choice)).ownerHasAccess).toBe(true);
  });

  test('with actions that change something, whoever adds it has to choose if what is sent is recorded', async () => {
    const company = await newCompany();
    stubComposio();
    const { logInputs, ...open } = choice;
    const add = async (change: Partial<FunctionArgs<typeof api.cloud.addTool>>) => {
      const { slug } = await company.as('jonas').action(api.cloud.addTool, { ...open, ...change });
      return (await savedTool(company, await company.toolId(slug))).tool?.logInputs;
    };
    await expect(add({})).rejects.toThrow('Choose if the app records what AI apps send');
    expect(await add({ logInputs })).toBe(false);
    expect(await add({ logInputs: true })).toBe(true);
    expect(await add({ actions: choice.actions.slice(0, 1) })).toBe(false);
  });

  test('agent names stay short and unique', async () => {
    const company = await newCompany();
    const long = `LINEAR_${'GET_A_VERY_LONG_NAME_'.repeat(5)}`;
    const remoteNames = [`${long}ONE`, `${long}TWO`, 'LINEAR_ODD-NAME.V2'];
    stubComposio({ 'GET /tools': () => page(remoteNames.map((name) => remoteTool(name, 'Long', []))) });
    const { slug } = await company.as('jonas').action(api.cloud.addTool, {
      ...choice,
      actions: remoteNames.map((remoteName) => ({ ...choice.actions[1], remoteName })),
    });
    const { actions } = await savedTool(company, await company.toolId(slug));
    const names = actions.map((action) => `${slug}_${action.name}`);
    expect(new Set(names).size).toBe(3);
    for (const name of names) expect(name).toMatch(/^[a-zA-Z0-9_]{1,64}$/);
    expect(names).toContain('linear_odd_name_v2');
  });

  test('refuses unknown actions, shared accounts by non-admins and apps nobody can sign in to', async () => {
    const { as } = await newCompany();
    stubComposio();
    const add = (key: string, change: Partial<FunctionArgs<typeof api.cloud.addTool>>) =>
      as(key).action(api.cloud.addTool, { ...choice, ...change });
    const foreign = [{ ...choice.actions[0], remoteName: 'GMAIL_SEND_EMAIL' }];
    await expect(add('mira', { actions: foreign })).rejects.toThrow('does not offer one of these actions');
    await expect(add('mira', { actions: [] })).rejects.toThrow('Choose at least one action');
    await expect(add('mira', { account: 'shared' })).rejects.toThrow('Only admins can set up a shared account');
    stubComposio({
      'GET /auth_configs': () => page([]),
      'GET /toolkits/linear': () => ({
        body: toolkit({
          composio_managed_auth_schemes: [],
          auth_config_details: [
            { mode: 'OAUTH2', fields: { auth_config_creation: { required: [{ name: 'client_id' }], optional: [] } } },
          ],
        }),
      }),
    });
    await expect(add('mira', {})).rejects.toThrow('An admin has to set up sign-in for Linear');
  });
});

describe('adding actions later', () => {
  const more = { remoteName: 'LINEAR_DELETE_LINEAR_ISSUE', level: 'change' as const, check: 'always' as const };

  test('the first action that changes something asks if the tool records what is sent', async () => {
    stubComposio();
    const company = await newCompany();
    const { logInputs, ...open } = choice;
    const { slug } = await company.as('jonas').action(api.cloud.addTool, { ...open, actions: [choice.actions[0]] });
    const toolId = await company.toolId(slug);
    const add = async (record?: boolean) =>
      await company.as('jonas').action(api.cloud.addActions, { toolId, actions: [more], logInputs: record });
    await expect(add()).rejects.toThrow('records what AI apps send');
    await add(!logInputs);
    expect((await savedTool(company, toolId)).tool?.logInputs).toBe(true);
  });

  test('the owner adds what is missing, once, and the history says so', async () => {
    stubComposio();
    const company = await companyWithLinear();
    const { as, linear: toolId } = company;
    const offered = await as('jonas').action(api.cloud.moreActions, { toolId });
    expect(offered.map(({ title }) => title)).toEqual(['Delete Linear issue', 'Run query or mutation']);
    for (const actions of [[more], [more, choice.actions[0]]]) {
      await as('jonas').action(api.cloud.addActions, { toolId, actions });
    }
    const { actions } = await savedTool(company, toolId);
    expect(actions.map(({ name }) => name).sort()).toEqual([
      'create_linear_issue',
      'delete_linear_issue',
      'search_issues',
    ]);
    const added = (await as('jonas').query(api.tools.history, { toolId })).filter(({ detail }) =>
      detail.includes('Delete Linear issue'),
    );
    expect(added.map(({ detail }) => detail)).toEqual(['Added "Delete Linear issue"']);
  });

  test('only who runs the tool can add, and only what the app offers', async () => {
    stubComposio();
    const { as, linear: toolId, open } = await companyWithLinear();
    await open('mira');
    await expect(as('mira').action(api.cloud.moreActions, { toolId })).rejects.toThrow();
    await expect(as('mira').action(api.cloud.addActions, { toolId, actions: [more] })).rejects.toThrow();
    const foreign = { ...more, remoteName: 'GMAIL_SEND_EMAIL' };
    await expect(as('jonas').action(api.cloud.addActions, { toolId, actions: [foreign] })).rejects.toThrow(
      'does not offer one of these actions',
    );
  });

  test('an owner who can only look cannot slip in a change as a lookup', async () => {
    stubComposio();
    const company = await companyWithLinear();
    const { as, linear: toolId, open } = company;
    const miraId = await company.personId('mira');
    await as('jonas').mutation(api.tools.update, { toolId, ownerId: miraId });
    await open('mira');
    const sneaky = { ...more, level: 'look' as const, check: 'run' as const };
    await expect(as('mira').action(api.cloud.addActions, { toolId, actions: [sneaky] })).rejects.toThrow(
      "You can't open a tool for yourself",
    );
    expect((await savedTool(company, toolId)).actions).toHaveLength(2);
    await as('mira').action(api.cloud.addActions, { toolId, actions: [more] });
    expect((await savedTool(company, toolId)).actions).toHaveLength(3);
  });
});

describe('connecting an account', () => {
  test('the link belongs to the signed-in person and only Composio can confirm it', async () => {
    const outside = stubComposio();
    const { as, linear: toolId, personId, open, accounts } = await companyWithLinear();
    await expect(as('mira').action(api.cloud.connectAccount, { toolId })).rejects.toThrow(
      'Ask for access to Linear first',
    );
    await open('mira');
    expect(await as('mira').action(api.cloud.confirmAccount, { toolId })).toEqual({ connected: false });
    expect(await as('mira').action(api.cloud.connectAccount, { toolId })).toEqual({
      url: 'https://connect.composio.dev/link/lt_1',
    });
    const mira = await personId('mira');
    expect(outside.to('POST /connected_accounts/link')[0].body).toEqual({
      auth_config_id: 'ac_1',
      user_id: mira,
      callback_url: 'https://tools.rackline.example/tools/linear',
    });
    expect(await accounts()).toMatchObject([{ personId: mira, externalId: 'ca_1', status: 'pending' }]);
    expect(await as('mira').action(api.cloud.confirmAccount, { toolId })).toEqual({ connected: true });
    expect(outside.to('GET /connected_accounts')[0].query).toEqual({
      connected_account_ids: 'ca_1',
      user_ids: mira,
      toolkit_slugs: 'linear',
      statuses: 'ACTIVE',
    });
    expect((await as('mira').query(api.tools.get, { slug: 'linear' }))?.account).toEqual({
      type: 'personal',
      connected: true,
    });
    await expect(as('mira').action(api.cloud.connectAccount, { toolId })).rejects.toThrow('already connected');
  });

  test.each([
    ['another person', { user_id: 'someone_else' }],
    ['another account', { id: 'ca_other' }],
    ['another app', { toolkit: { slug: 'gmail' } }],
    ['a link nobody finished', { status: 'INITIATED' }],
    ['a disabled account', { is_disabled: true }],
  ])('%s is never accepted', async (_, wrong) => {
    stubComposio({ 'GET /connected_accounts': (call) => page([activeAccount(call, wrong)]) });
    const { connect, accounts, run } = await companyWithLinear();
    expect(await connect('jonas')).toEqual({ connected: false });
    expect(await accounts()).toMatchObject([{ status: 'pending' }]);
    expect(await run('jonas')).toMatchObject({ ok: false });
  });

  test('sign-in is set up once when the app has none yet', async () => {
    const outside = stubComposio({
      'GET /auth_configs': () => page([]),
      'POST /auth_configs': () => ({ status: 201, body: { toolkit: {}, auth_config: { id: 'ac_new' } } }),
    });
    const { connect } = await companyWithLinear();
    expect(outside.to('POST /auth_configs')).toHaveLength(0);
    await connect('jonas');
    expect(outside.to('POST /auth_configs')[0].body).toEqual({
      toolkit: { slug: 'linear' },
      auth_config: { type: 'use_composio_managed_auth' },
    });
    expect(outside.to('POST /connected_accounts/link')[0].body).toMatchObject({ auth_config_id: 'ac_new' });
  });

  test('a shared account is connected by the owner or an admin and used by everyone with access', async () => {
    const outside = stubComposio();
    const { as, linear: toolId, open, connect, run } = await companyWithLinear('shared');
    await open('mira');
    expect(await run('mira')).toMatchObject({ problem: expect.stringContaining('shared Linear account') });
    await expect(as('mira').action(api.cloud.connectAccount, { toolId })).rejects.toThrow('Only the owner');
    await connect('jonas');
    expect(await run('mira')).toMatchObject({ ok: true });
    expect(outside.to('POST /tools/execute/LINEAR_SEARCH_ISSUES')[0].body).toMatchObject({ user_id: `tool_${toolId}` });
    await expect(as('mira').action(api.cloud.disconnectAccount, { toolId })).rejects.toThrow('Only the owner');
    await as('jonas').action(api.cloud.disconnectAccount, { toolId });
    const history = await as('jonas').query(api.tools.history, { toolId });
    expect(history.slice(0, 2)).toMatchObject([
      { actor: 'Jonas Weil', detail: 'Shared account: connected, now not connected' },
      { actor: 'Jonas Weil', detail: 'Shared account: not connected, now connected' },
    ]);
  });

  test('disconnecting also ends it at Composio, and keeps it when that fails', async () => {
    stubComposio({ 'DELETE /connected_accounts/ca_1': () => failure(500, 'Oops') });
    const { as, linear: toolId, connect, accounts, t } = await companyWithLinear();
    await connect('jonas');
    await expect(as('jonas').action(api.cloud.disconnectAccount, { toolId })).rejects.toThrow('Could not disconnect');
    expect(await accounts()).toHaveLength(1);
    await t.run(async (ctx) => {
      for (const grant of await ctx.db.query('grants').take(100)) await ctx.db.delete('grants', grant._id);
    });
    const outside = stubComposio();
    await as('jonas').action(api.cloud.disconnectAccount, { toolId });
    expect(outside.calls[0].query).toEqual({ revoke_on_delete: 'true' });
    expect(await accounts()).toHaveLength(0);
  });
});

describe('running a cloud action', () => {
  const execute = 'POST /tools/execute/LINEAR_SEARCH_ISSUES';

  test('uses the account of the person who asks, never someone else’s', async () => {
    const outside = stubComposio();
    const { personId, open, connect, run } = await companyWithLinear();
    await open('mira');
    await connect('jonas');
    expect(await run('mira')).toEqual({
      ok: false,
      problem: 'Connect your Linear account first, then try again: https://tools.rackline.example/tools/linear',
    });
    expect(outside.to(execute)).toHaveLength(0);
    const outcome = await run('jonas');
    expect(outcome.ok && JSON.parse(outcome.text)).toEqual({ issues: ['Dock 14'] });
    expect(outside.to(execute)[0].body).toEqual({
      user_id: await personId('jonas'),
      connected_account_id: 'ca_1',
      arguments: { query: 'dock' },
    });
  });

  test('long results are cut', async () => {
    stubComposio({
      [execute]: () => ({ body: { data: { text: 'x'.repeat(190_000) }, error: null, successful: true } }),
    });
    const { connect, run } = await companyWithLinear();
    await connect('jonas');
    const outcome = await run('jonas');
    expect(outcome.ok && outcome.text.length).toBeLessThan(101_000);
    expect(outcome.ok && outcome.text).toContain('The rest was cut off');
  });

  test.each([
    [
      { body: { data: {}, error: 'Issue not found', successful: false } },
      'Linear did not accept this: Issue not found',
    ],
    [
      { body: { data: {}, error: 'Traceback (most recent call last):\n  File "a.py"', successful: false } },
      'Linear did not accept this.',
    ],
    [failure(400, 'Missing required field: query\n    at run (/srv/app.js:3)'), 'Missing required field: query'],
    [failure(401, 'Invalid key ak_secret'), 'An admin has to check the Composio key.'],
    [failure(429, 'Slow down'), 'Linear is busy.'],
  ])('a failure is told in plain words (%#)', async (answer, words) => {
    stubComposio({ [execute]: () => answer });
    const { connect, run } = await companyWithLinear();
    await connect('jonas');
    const outcome = await run('jonas');
    expect(outcome).toEqual({ ok: false, problem: expect.stringContaining(words) });
    expect(JSON.stringify(outcome)).not.toMatch(/ak_secret|a\.py|app\.js/);
  });

  test('an unclear answer is reported as unknown, so nobody repeats the change blindly', async () => {
    stubComposio({ [execute]: () => failure(502, 'Bad gateway') });
    const { connect, run } = await companyWithLinear();
    await connect('jonas');
    expect(await run('jonas')).toEqual({
      ok: false,
      ended: 'unknown',
      problem: expect.stringContaining('Check in Linear whether it worked'),
    });
  });

  test('an account that stopped working asks to connect again', async () => {
    stubComposio();
    const { as, linear: toolId, connect, run } = await companyWithLinear();
    await connect('jonas');
    stubComposio({ [execute]: () => failure(422, 'Account expired'), 'GET /connected_accounts': () => page([]) });
    expect(await run('jonas')).toMatchObject({ problem: expect.stringContaining('Connect your Linear account') });
    expect((await as('jonas').query(api.tools.get, { slug: 'linear' }))?.account?.connected).toBe(false);
    await as('jonas').action(api.cloud.connectAccount, { toolId });
  });

  test('without a key, or with unreadable details, nothing is sent', async () => {
    const outside = stubComposio();
    const { connect, run } = await companyWithLinear();
    await connect('jonas');
    expect(await run('jonas', '[1]')).toMatchObject({ problem: expect.stringContaining('could not be read') });
    vi.stubEnv('COMPOSIO_API_KEY', undefined);
    expect(await run('jonas')).toMatchObject({ problem: expect.stringContaining('Cloud apps are not set up yet') });
    expect(outside.to(execute)).toHaveLength(0);
  });
});
