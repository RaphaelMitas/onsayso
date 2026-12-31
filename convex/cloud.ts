import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, internalMutation, internalQuery } from './_generated/server';
import type { Level } from './lib/access';
import { levelOn } from './lib/access';
import type { Risk } from './lib/actionAdvice';
import { isEveryday, riskOf, summaryOf } from './lib/actionAdvice';
import { changed } from './lib/changeWords';
import { cloudAccountOf } from './lib/cloudAccount';
import type { RemoteTool } from './lib/composioApi';
import {
  actionName,
  deleteConnection,
  findSignIn,
  guessLevel,
  isConnected,
  loadRemoteTools,
  loadToolkit,
  plainTitle,
  searchToolkits,
  startConnection,
} from './lib/composioApi';
import { appLink } from './lib/links';
import { openForOwner, passSelfGain } from './lib/openAccess';
import { refuse } from './lib/refuse';
import { currentPerson, log, requirePerson, requireToolRunner, runsTool } from './lib/viewer';
import schema, { actionCheck, level } from './schema';
import { actionsOf, MAX_ACTIONS, toolCalled } from './tools';

const MAX_AGENT_NAME = 64;
const MAX_SLUG = 24;
const CHOOSE_RECORDING = 'Choose if the app records what AI apps send.';

type App = { slug: string; name: string; description: string; logo: string | null };
type AppAction = {
  remoteName: string;
  title: string;
  summary: string;
  level: Level;
  risk: Risk | null;
  isEveryday: boolean;
};

const accountKind = v.union(v.literal('personal'), v.literal('shared'));
const choices = v.array(v.object({ remoteName: v.string(), level, check: actionCheck }));
const newActions = v.array(
  schema.tables.actions.validator.pick('remoteName', 'title', 'description', 'level', 'check', 'inputSchema'),
);

const describe = (tool: RemoteTool) => tool.human_description || tool.description;

async function offeredActions(app: string): Promise<AppAction[]> {
  return (await loadRemoteTools(app))
    .filter((tool) => !tool.is_deprecated)
    .map((tool) => ({
      remoteName: tool.slug,
      title: plainTitle(tool),
      summary: summaryOf(describe(tool)),
      level: guessLevel(tool.tags),
      risk: riskOf(tool),
      isEveryday: isEveryday(tool.slug, app),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

async function describeChoices(app: { slug: string; name: string }, picked: Infer<typeof choices>) {
  const chosen = new Map(picked.map((choice) => [choice.remoteName, choice]));
  if (chosen.size === 0) refuse('Choose at least one action.');
  if (chosen.size > MAX_ACTIONS) refuse(`Choose at most ${MAX_ACTIONS} actions.`);
  const offered = new Map((await loadRemoteTools(app.slug)).map((tool) => [tool.slug, tool]));
  let isLoosened = false;
  const actions = [...chosen.values()].map((choice) => {
    const tool = offered.get(choice.remoteName) ?? refuse(`${app.name} does not offer one of these actions.`);
    isLoosened ||= choice.level === 'look' && guessLevel(tool.tags) === 'change';
    return {
      ...choice,
      title: plainTitle(tool),
      description: describe(tool),
      inputSchema: JSON.stringify(tool.input_parameters),
    };
  });
  return { actions, isLoosened };
}

export const viewer = internalQuery({
  args: {},
  handler: async (ctx) => {
    const { isAdmin } = await requirePerson(ctx);
    return { isAdmin };
  },
});

export const searchApps = action({
  args: { text: v.string() },
  handler: async (ctx, { text }): Promise<App[]> => {
    await ctx.runQuery(internal.cloud.viewer, {});
    return (await searchToolkits(text.trim())).map(({ slug, name, meta }) => ({
      slug,
      name,
      description: summaryOf(meta.description),
      logo: meta.logo || null,
    }));
  },
});

export const appActions = action({
  args: { app: v.string() },
  handler: async (ctx, { app }): Promise<AppAction[]> => {
    await ctx.runQuery(internal.cloud.viewer, {});
    return await offeredActions(app);
  },
});

export const addTool = action({
  args: {
    app: v.string(),
    name: v.string(),
    description: v.string(),
    account: accountKind,
    actions: choices,
    logInputs: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{ slug: string; ownerHasAccess: boolean }> => {
    const { isAdmin } = await ctx.runQuery(internal.cloud.viewer, {});
    if (args.account === 'shared' && !isAdmin) refuse('Only admins can set up a shared account.');
    const name = args.name.trim();
    if (!name) refuse('Enter a name.');
    if (args.logInputs === undefined && args.actions.some((each) => each.level === 'change')) {
      refuse(CHOOSE_RECORDING);
    }
    const toolkit = await loadToolkit(args.app);
    await findSignIn(toolkit);
    const { actions } = await describeChoices(toolkit, args.actions);
    const webUrl = toolkit.meta.app_url?.startsWith('https://') ? toolkit.meta.app_url : undefined;
    return await ctx.runMutation(internal.cloud.saveTool, {
      toolkit: toolkit.slug,
      name,
      description: args.description.trim(),
      webUrl,
      account: args.account,
      logInputs: args.logInputs ?? false,
      actions,
    });
  },
});

function* numbered(base: string, max: number) {
  yield base.slice(0, max);
  for (let count = 2; ; count += 1) yield `${base.slice(0, max - String(count).length)}${count}`;
}

export async function freeSlug(ctx: QueryCtx, name: string) {
  for (const slug of numbered(name.toLowerCase().replace(/[^a-z0-9]/g, ''), MAX_SLUG)) {
    if (slug && slug !== 'new' && !(await toolCalled(ctx, slug))) return slug;
  }
  refuse('There is no free address for this tool.');
}

async function insertActions(
  ctx: MutationCtx,
  {
    toolId,
    slug,
    toolkit,
    actions,
  }: { toolId: Id<'tools'>; slug: string; toolkit: string; actions: Infer<typeof newActions> },
) {
  const existing = await actionsOf(ctx, toolId);
  const used = new Set(existing.map(({ name }) => name));
  const known = new Set(existing.map(({ remoteName }) => remoteName));
  const added = actions.filter(({ remoteName }) => !known.has(remoteName));
  if (existing.length + added.length > MAX_ACTIONS) refuse(`A tool can have at most ${MAX_ACTIONS} actions.`);
  for (const action of added) {
    for (const name of numbered(actionName(action.remoteName, toolkit), MAX_AGENT_NAME - slug.length - 1)) {
      if (used.has(name)) continue;
      used.add(name);
      await ctx.db.insert('actions', { ...action, toolId, name, enabled: true });
      break;
    }
  }
  return added;
}

export const saveTool = internalMutation({
  args: {
    toolkit: v.string(),
    name: v.string(),
    description: v.string(),
    webUrl: v.optional(v.string()),
    account: accountKind,
    logInputs: v.boolean(),
    actions: newActions,
  },
  handler: async (ctx, { actions, ...app }) => {
    const person = await requirePerson(ctx);
    if (app.account === 'shared' && !person.isAdmin) refuse('Only admins can set up a shared account.');
    const slug = await freeSlug(ctx, app.toolkit);
    const toolId = await ctx.db.insert('tools', {
      ...app,
      slug,
      ownerId: person._id,
      kind: 'cloud',
      status: person.isAdmin ? 'active' : 'draft',
      allowGroups: true,
      browser: 'own',
    });
    await insertActions(ctx, { toolId, slug, toolkit: app.toolkit, actions });
    await log(ctx, { kind: 'tool.added', actorId: person._id, toolId, detail: `Added ${app.name}` });
    const hasOwnAccount = app.account === 'personal';
    return { slug, ownerHasAccess: await openForOwner(ctx, { actor: person, owner: person, toolId, hasOwnAccount }) };
  },
});

async function requireCloudApp(ctx: QueryCtx, toolId: Id<'tools'>) {
  const { person, tool } = await requireToolRunner(ctx, toolId);
  return { person, tool, toolkit: tool.toolkit ?? refuse('Only cloud apps can get more actions here.') };
}

export const appOf = internalQuery({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }) => {
    const { tool, toolkit } = await requireCloudApp(ctx, toolId);
    const known = (await actionsOf(ctx, toolId)).map(({ remoteName }) => remoteName);
    return { slug: toolkit, name: tool.name, known };
  },
});

export const moreActions = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<AppAction[]> => {
    const { slug, known } = await ctx.runQuery(internal.cloud.appOf, { toolId });
    return (await offeredActions(slug)).filter(({ remoteName }) => !known.includes(remoteName));
  },
});

export const addActions = action({
  args: { toolId: v.id('tools'), actions: choices, logInputs: v.optional(v.boolean()) },
  handler: async (ctx, { toolId, actions, logInputs }): Promise<void> => {
    const app = await ctx.runQuery(internal.cloud.appOf, { toolId });
    const described = await describeChoices(app, actions);
    await ctx.runMutation(internal.cloud.saveActions, { toolId, logInputs, ...described });
  },
});

export const saveActions = internalMutation({
  args: {
    toolId: v.id('tools'),
    actions: newActions,
    isLoosened: v.boolean(),
    logInputs: v.optional(v.boolean()),
  },
  handler: async (ctx, { toolId, actions, isLoosened, logInputs }) => {
    const { person, tool, toolkit } = await requireCloudApp(ctx, toolId);
    const changes = ({ level: each }: { level: Level }) => each === 'change';
    const isFirstChange = actions.some(changes) && !(await actionsOf(ctx, toolId)).some(changes);
    if (isFirstChange && !tool.logInputs && logInputs === undefined) refuse(CHOOSE_RECORDING);
    const added = await insertActions(ctx, { toolId, slug: tool.slug, toolkit, actions });
    if (added.length === 0) return;
    if (isFirstChange && logInputs) {
      await ctx.db.patch('tools', toolId, { logInputs });
      const recorded = 'Now records what AI apps send';
      await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail: recorded });
    }
    const detail = `Added ${added.map(({ title }) => `"${title}"`).join(', ')}`;
    await log(ctx, { kind: 'tool.changed', actorId: person._id, toolId, detail });
    if (isLoosened) await passSelfGain(ctx, { actor: person, toolId, detail: `${person.name}: ${detail}` });
  },
});

async function requireAccount(ctx: QueryCtx, toolId: Id<'tools'>, isLeaving: boolean) {
  const person = await requirePerson(ctx);
  const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
  if (tool.account === 'shared') {
    if (!runsTool(person, tool)) refuse('Only the owner of this tool or an admin can do this.');
  } else if (!isLeaving) {
    if (tool.status !== 'active') refuse(`${tool.name} is not available right now.`);
    if (!(await levelOn(ctx, person, tool))) refuse(`Ask for access to ${tool.name} first.`);
  }
  return await cloudAccountOf(ctx, tool, person._id);
}

export const accountFor = internalQuery({
  args: { toolId: v.id('tools'), isLeaving: v.boolean() },
  handler: async (ctx, { toolId, isLeaving }) => await requireAccount(ctx, toolId, isLeaving),
});

function refuseConnected(name: string): never {
  refuse(`${name} is already connected. Disconnect it first to use another account.`);
}

export const saveAccount = internalMutation({
  args: { toolId: v.id('tools'), externalId: v.string() },
  handler: async (ctx, { toolId, externalId }) => {
    const { account, holder, name } = await requireAccount(ctx, toolId, false);
    if (account?.status === 'active') refuseConnected(name);
    if (account) await ctx.db.patch('accounts', account.id, { externalId });
    else await ctx.db.insert('accounts', { toolId, personId: holder, externalId, status: 'pending' });
    return account?.externalId ?? null;
  },
});

async function sameAccount(ctx: MutationCtx, accountId: Id<'accounts'>, externalId: string) {
  const account = await ctx.db.get('accounts', accountId);
  return account?.externalId === externalId ? account : null;
}

async function logShared(ctx: MutationCtx, { toolId, personId, status }: Doc<'accounts'>, isConnected: boolean) {
  if (personId) return;
  const words = (isOn: boolean) => (isOn ? 'connected' : 'not connected');
  const actorId = (await currentPerson(ctx))?._id;
  for (const detail of changed('Shared account', words(status === 'active'), words(isConnected))) {
    await log(ctx, { kind: 'tool.changed', actorId, toolId, detail });
  }
}

export const setAccountStatus = internalMutation({
  args: { accountId: v.id('accounts'), externalId: v.string(), status: schema.tables.accounts.validator.fields.status },
  handler: async (ctx, { accountId, externalId, status }) => {
    const account = await sameAccount(ctx, accountId, externalId);
    if (!account) return;
    await ctx.db.patch('accounts', accountId, { status });
    await logShared(ctx, account, status === 'active');
  },
});

export const removeAccount = internalMutation({
  args: { accountId: v.id('accounts'), externalId: v.string() },
  handler: async (ctx, { accountId, externalId }) => {
    const account = await sameAccount(ctx, accountId, externalId);
    if (!account) return;
    await ctx.db.delete('accounts', accountId);
    await logShared(ctx, account, false);
  },
});

export const connectAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<{ url: string }> => {
    const { account, name, slug, toolkit, userId } = await ctx.runQuery(internal.cloud.accountFor, {
      toolId,
      isLeaving: false,
    });
    if (account?.status === 'active') refuseConnected(name);
    const callbackUrl = appLink(`/tools/${slug}`);
    const { url, externalId } = await startConnection({ toolkit, userId, callbackUrl });
    const replaced = await ctx.runMutation(internal.cloud.saveAccount, { toolId, externalId });
    if (replaced) await deleteConnection(replaced);
    return { url };
  },
});

export const confirmAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<{ connected: boolean }> => {
    const { account, toolkit, userId } = await ctx.runQuery(internal.cloud.accountFor, { toolId, isLeaving: false });
    if (!account) return { connected: false };
    const { id: accountId, externalId } = account;
    const connected = await isConnected({ externalId, userId, toolkit });
    await ctx.runMutation(internal.cloud.setAccountStatus, {
      accountId,
      externalId,
      status: connected ? 'active' : 'pending',
    });
    return { connected };
  },
});

export const disconnectAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<void> => {
    const { account, name } = await ctx.runQuery(internal.cloud.accountFor, { toolId, isLeaving: true });
    if (!account) return;
    if (!(await deleteConnection(account.externalId))) refuse(`Could not disconnect ${name}. Try again in a minute.`);
    await ctx.runMutation(internal.cloud.removeAccount, { accountId: account.id, externalId: account.externalId });
  },
});
