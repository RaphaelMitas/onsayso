import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, internalMutation, internalQuery } from './_generated/server';
import type { Level } from './lib/access';
import { levelOn } from './lib/access';
import { cloudAccountOf } from './lib/cloudAccount';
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
import { openForOwner } from './lib/openAccess';
import { refuse } from './lib/refuse';
import { log, requirePerson, runsTool } from './lib/viewer';
import schema, { actionCheck, level } from './schema';
import { toolCalled } from './tools';

const MAX_ACTIONS = 200;
const MAX_AGENT_NAME = 64;
const MAX_SLUG = 24;

type App = { slug: string; name: string; description: string; logo: string | null };
type AppAction = { remoteName: string; title: string; description: string; level: Level };

const accountKind = v.union(v.literal('personal'), v.literal('shared'));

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
      description: meta.description,
      logo: meta.logo || null,
    }));
  },
});

export const appActions = action({
  args: { app: v.string() },
  handler: async (ctx, { app }): Promise<AppAction[]> => {
    await ctx.runQuery(internal.cloud.viewer, {});
    return (await loadRemoteTools(app))
      .map((tool) => ({
        remoteName: tool.slug,
        title: plainTitle(tool),
        description: tool.human_description || tool.description,
        level: guessLevel(tool.tags),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  },
});

export const addTool = action({
  args: {
    app: v.string(),
    name: v.string(),
    description: v.string(),
    account: accountKind,
    actions: v.array(v.object({ remoteName: v.string(), level, check: actionCheck })),
  },
  handler: async (ctx, args): Promise<{ slug: string; ownerHasAccess: boolean }> => {
    const { isAdmin } = await ctx.runQuery(internal.cloud.viewer, {});
    if (args.account === 'shared' && !isAdmin) refuse('Only admins can set up a shared account.');
    const name = args.name.trim();
    if (!name) refuse('Enter a name.');
    const chosen = new Map(args.actions.map((choice) => [choice.remoteName, choice]));
    if (chosen.size === 0) refuse('Choose at least one action.');
    if (chosen.size > MAX_ACTIONS) refuse(`Choose at most ${MAX_ACTIONS} actions.`);
    const toolkit = await loadToolkit(args.app);
    await findSignIn(toolkit);
    const offered = new Map((await loadRemoteTools(toolkit.slug)).map((tool) => [tool.slug, tool]));
    const actions = [...chosen.values()].map((choice) => {
      const tool = offered.get(choice.remoteName) ?? refuse(`${toolkit.name} does not offer one of these actions.`);
      return {
        ...choice,
        title: plainTitle(tool),
        description: tool.human_description || tool.description,
        inputSchema: JSON.stringify(tool.input_parameters),
      };
    });
    const webUrl = toolkit.meta.app_url?.startsWith('https://') ? toolkit.meta.app_url : undefined;
    return await ctx.runMutation(internal.cloud.saveTool, {
      toolkit: toolkit.slug,
      name,
      description: args.description.trim(),
      webUrl,
      account: args.account,
      actions,
    });
  },
});

function* numbered(base: string, max: number) {
  yield base.slice(0, max);
  for (let count = 2; ; count += 1) yield `${base.slice(0, max - String(count).length)}${count}`;
}

async function freeSlug(ctx: QueryCtx, toolkit: string) {
  for (const slug of numbered(toolkit.toLowerCase().replace(/[^a-z0-9]/g, ''), MAX_SLUG)) {
    if (slug && !(await toolCalled(ctx, slug))) return slug;
  }
  refuse('There is no free address for this tool.');
}

export const saveTool = internalMutation({
  args: {
    toolkit: v.string(),
    name: v.string(),
    description: v.string(),
    webUrl: v.optional(v.string()),
    account: accountKind,
    actions: v.array(
      schema.tables.actions.validator.pick('remoteName', 'title', 'description', 'level', 'check', 'inputSchema'),
    ),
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
      logInputs: false,
      browser: 'own',
    });
    const used = new Set<string>();
    for (const action of actions) {
      for (const name of numbered(actionName(action.remoteName, app.toolkit), MAX_AGENT_NAME - slug.length - 1)) {
        if (used.has(name)) continue;
        used.add(name);
        await ctx.db.insert('actions', { ...action, toolId, name, enabled: true });
        break;
      }
    }
    await log(ctx, { kind: 'tool.added', actorId: person._id, toolId, detail: `Added ${app.name}` });
    const hasOwnAccount = app.account === 'personal';
    return { slug, ownerHasAccess: await openForOwner(ctx, { actor: person, owner: person, toolId, hasOwnAccount }) };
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
  return (await ctx.db.get('accounts', accountId))?.externalId === externalId;
}

export const setAccountStatus = internalMutation({
  args: { accountId: v.id('accounts'), externalId: v.string(), status: schema.tables.accounts.validator.fields.status },
  handler: async (ctx, { accountId, externalId, status }) => {
    if (await sameAccount(ctx, accountId, externalId)) await ctx.db.patch('accounts', accountId, { status });
  },
});

export const removeAccount = internalMutation({
  args: { accountId: v.id('accounts'), externalId: v.string() },
  handler: async (ctx, { accountId, externalId }) => {
    if (await sameAccount(ctx, accountId, externalId)) await ctx.db.delete('accounts', accountId);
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
