import { v } from 'convex/values';
import type { Infer } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalMutation, mutation, query } from './_generated/server';
import { actionChanges } from './lib/changeWords';
import { DEMO_OFFICE } from './lib/demoCompany';
import { mcpAddress } from './lib/links';
import { openForOwner, passSelfGain } from './lib/openAccess';
import { askAgainAsChange } from './lib/becomeChange';
import { refuse } from './lib/refuse';
import { handOver } from './lib/successors';
import { hashOf, newSecret } from './lib/secrets';
import { log, requireAdmin } from './lib/viewer';
import schema, { actionChoices } from './schema';
import { actionsOf, MAX_ACTIONS, toolCalled } from './tools';

const offers = schema.tables.connectors.validator.fields.offers;
type Offer = Infer<typeof offers>[number];
type Choices = Infer<typeof actionChoices>;

type ConnectorCard = {
  id: Id<'connectors'>;
  name: string;
  lastSeenAt: number | null;
  isWaiting: boolean;
  offers: (Offer & { added: boolean })[];
};

const MAX_CONNECTORS = 100;
const MAX_TOOLS = 100;
const UNUSED_KEY_MS = 60 * 60 * 1000;
const HASH = /^[0-9a-f]{64}$/;
const SLUG = /^[a-z0-9-]{1,30}$/;
const ACTION = /^[a-z0-9_]{1,30}$/;
const TOO_OLD = 'This command is too old. Make a new one in the app.';
const defaultCheck = { look: 'run', change: 'ask' } as const;

export async function connectorWith(ctx: QueryCtx, key: string) {
  const keyHash = await hashOf(key);
  const connector = await ctx.db
    .query('connectors')
    .withIndex('by_key', (q) => q.eq('keyHash', keyHash))
    .unique();
  if (!connector || connector.revoked) refuse('This connector key is not valid.');
  if (connector.keyUntil && connector.keyUntil < Date.now()) refuse(TOO_OLD);
  return connector;
}

async function toolsThrough(ctx: QueryCtx, connectorId: Id<'connectors'>) {
  return await ctx.db
    .query('tools')
    .withIndex('by_connector', (q) => q.eq('connectorId', connectorId))
    .take(MAX_TOOLS);
}

export const list = query({
  args: {},
  handler: async (ctx): Promise<ConnectorCard[]> => {
    await requireAdmin(ctx);
    const connectors = await ctx.db.query('connectors').take(MAX_CONNECTORS);
    return await Promise.all(
      connectors
        .filter((connector) => !connector.revoked)
        .map(async (connector) => {
          const added = new Set((await toolsThrough(ctx, connector._id)).map((tool) => tool.slug));
          return {
            id: connector._id,
            name: connector.name,
            lastSeenAt: connector.lastSeenAt ?? null,
            isWaiting: connector.keyUntil !== undefined,
            offers: connector.offers.map((offer) => ({ ...offer, added: added.has(offer.slug) })),
          };
        }),
    );
  },
});

type NewKey = { connectorId: Id<'connectors'>; key: string; url: string };

export const create = action({
  args: { name: v.string() },
  handler: async (ctx, { name }): Promise<NewKey> => {
    const key = newSecret('klc');
    const connectorId = await ctx.runMutation(internal.connectors.save, { name, keyHash: await hashOf(key) });
    return { connectorId, key, url: env.CONVEX_CLOUD_URL };
  },
});

export const renew = action({
  args: { connectorId: v.id('connectors') },
  handler: async (ctx, { connectorId }): Promise<NewKey> => {
    const key = newSecret('klc');
    await ctx.runMutation(internal.connectors.replaceKey, { connectorId, keyHash: await hashOf(key) });
    return { connectorId, key, url: env.CONVEX_CLOUD_URL };
  },
});

export const save = internalMutation({
  args: { name: v.string(), keyHash: v.string() },
  handler: async (ctx, { name, keyHash }): Promise<Id<'connectors'>> => {
    const admin = await requireAdmin(ctx);
    if (!name.trim()) refuse('Enter a name.');
    const connectorId = await ctx.db.insert('connectors', {
      name: name.trim(),
      keyHash,
      keyUntil: Date.now() + UNUSED_KEY_MS,
      revoked: false,
      offers: [],
    });
    const detail = `Made a key for the office connector ${name.trim()}`;
    await log(ctx, { kind: 'connector.changed', actorId: admin._id, detail });
    return connectorId;
  },
});

async function connectorToChange(ctx: QueryCtx, connectorId: Id<'connectors'>) {
  const connector = (await ctx.db.get('connectors', connectorId)) ?? refuse('This connector no longer exists.');
  if (env.DEMO_JWKS && connector.name === DEMO_OFFICE) refuse('The demo needs this connector.');
  return connector;
}

export const replaceKey = internalMutation({
  args: { connectorId: v.id('connectors'), keyHash: v.string() },
  handler: async (ctx, { connectorId, keyHash }) => {
    const admin = await requireAdmin(ctx);
    const connector = await connectorToChange(ctx, connectorId);
    if (connector.revoked) refuse('This connector no longer exists.');
    await ctx.db.patch('connectors', connectorId, {
      keyHash,
      keyUntil: Date.now() + UNUSED_KEY_MS,
      lastSeenAt: undefined,
    });
    const detail = `Made a new key for the office connector ${connector.name}`;
    await log(ctx, { kind: 'connector.changed', actorId: admin._id, detail });
  },
});

export const join = mutation({
  args: { key: v.string(), keyHash: v.string() },
  handler: async (ctx, { key, keyHash }): Promise<void> => {
    if (!HASH.test(keyHash)) refuse('This key is not right.');
    const connector = await connectorWith(ctx, key);
    if (!connector.keyUntil) refuse('This command was already used. Make a new one in the app.');
    await ctx.db.patch('connectors', connector._id, { keyHash, keyUntil: undefined });
    const detail = `The office connector ${connector.name} was started with its command`;
    await log(ctx, { kind: 'connector.changed', detail });
  },
});

export const revoke = mutation({
  args: { connectorId: v.id('connectors') },
  handler: async (ctx, { connectorId }): Promise<void> => {
    const admin = await requireAdmin(ctx);
    const connector = await connectorToChange(ctx, connectorId);
    if (connector.revoked) return;
    await ctx.db.patch('connectors', connectorId, { revoked: true });
    const detail = `Took back the key of the office connector ${connector.name}`;
    await log(ctx, { kind: 'connector.changed', actorId: admin._id, detail });
  },
});

async function isFree(ctx: QueryCtx, tool: Doc<'tools'>) {
  if (tool.kind !== 'intranet') return false;
  const connector = tool.connectorId && (await ctx.db.get('connectors', tool.connectorId));
  return !connector || connector.revoked;
}

const webPageOf = ({ webUrl }: Offer) => ({ webUrl, browser: webUrl ? ('linked' as const) : ('none' as const) });

async function applyOffer(ctx: MutationCtx, tool: Doc<'tools'>, offer: Offer, before?: Offer) {
  const rows = await actionsOf(ctx, tool._id);
  const turnedOff: string[] = [];
  for (const { name, ...next } of offer.actions) {
    const row = rows.find((candidate) => candidate.name === name);
    if (!row) {
      await ctx.db.insert('actions', {
        ...next,
        name,
        toolId: tool._id,
        remoteName: name,
        check: defaultCheck[next.level],
        enabled: false,
      });
      turnedOff.push(next.title);
      continue;
    }
    const known = before?.actions.find((candidate) => candidate.name === name) ?? row;
    const title = next.title === known.title ? row.title : next.title;
    const level = next.level === known.level ? row.level : next.level;
    const { description, inputSchema } = next;
    const isSame =
      title === row.title && level === row.level && description === row.description && inputSchema === row.inputSchema;
    if (isSame) continue;
    await ctx.db.patch('actions', row._id, { title, level, description, inputSchema, enabled: false });
    if (level === 'change' && row.level === 'look') await askAgainAsChange(ctx, row);
    const after = { ...row, ...(await ctx.db.get('actions', row._id)), enabled: row.enabled };
    for (const change of actionChanges(row, after)) {
      await log(ctx, { kind: 'tool.changed', toolId: tool._id, detail: `${change}, says the connector` });
    }
    turnedOff.push(title);
  }
  for (const row of rows) {
    if (row.enabled && !offer.actions.some((action) => action.name === row.name)) {
      await ctx.db.patch('actions', row._id, { enabled: false });
      turnedOff.push(row.title);
    }
  }
  if (turnedOff.length > 0) {
    const detail = `New, changed or gone in the connector, so turned off: ${turnedOff.join(', ')}`;
    await log(ctx, { kind: 'tool.changed', toolId: tool._id, detail });
  }
}

async function relink(ctx: MutationCtx, tool: Doc<'tools'>, connectorId: Id<'connectors'>, offer: Offer) {
  const old = tool.connectorId && (await ctx.db.get('connectors', tool.connectorId));
  await ctx.db.patch('tools', tool._id, { connectorId, ...webPageOf(offer) });
  await applyOffer(ctx, tool, offer, old ? old.offers.find(({ slug }) => slug === tool.slug) : undefined);
}

async function turnOn(
  ctx: MutationCtx,
  { toolId, offer, choices }: { toolId: Id<'tools'>; offer: Offer; choices: Choices },
) {
  const loosened: string[] = [];
  const rows = new Map((await actionsOf(ctx, toolId)).map((row) => [row.remoteName, row]));
  for (const { remoteName, level, check } of choices) {
    const row = rows.get(remoteName);
    const offered = offer.actions.find(({ name }) => name === remoteName);
    if (!row || !offered) refuse('The connector no longer offers one of these actions.');
    await ctx.db.patch('actions', row._id, { level, check, enabled: true });
    if (level === 'look' && offered.level === 'change') loosened.push(row.title);
  }
  return loosened;
}

export const addTool = mutation({
  args: {
    connectorId: v.id('connectors'),
    offer: v.string(),
    ownerId: v.id('people'),
    actions: v.optional(actionChoices),
  },
  handler: async (
    ctx,
    { connectorId, offer: slug, ownerId, actions: choices = [] },
  ): Promise<{ slug: string; ownerHasAccess: boolean }> => {
    const admin = await requireAdmin(ctx);
    const connector = await ctx.db.get('connectors', connectorId);
    if (!connector || connector.revoked) refuse('This connector no longer exists.');
    const offer = connector.offers.find((candidate) => candidate.slug === slug);
    if (!offer) refuse('The connector no longer offers this tool.');
    const owner = await ctx.db.get('people', ownerId);
    if (owner?.status !== 'active') refuse('Choose someone who is active.');

    const added = async (toolId: Id<'tools'>) => ({
      slug,
      ownerHasAccess: await openForOwner(ctx, { actor: admin, owner, toolId, hasOwnAccount: false }),
    });

    const existing = await toolCalled(ctx, slug);
    if (existing) {
      if (!(await isFree(ctx, existing))) refuse(`There is already a tool with the address "${slug}".`);
      await relink(ctx, existing, connectorId, offer);
      const loosened = await turnOn(ctx, { toolId: existing._id, offer, choices });
      if (loosened.length > 0) {
        const detail = `${admin.name}: Only looks things up now: ${loosened.join(', ')}`;
        await passSelfGain(ctx, { actor: admin, toolId: existing._id, detail });
      }
      await log(ctx, {
        kind: 'tool.changed',
        actorId: admin._id,
        toolId: existing._id,
        detail: `Connected through ${connector.name}`,
      });
      await handOver(ctx, admin, { tools: [{ id: existing._id, next: ownerId }], groups: [] });
      return await added(existing._id);
    }

    const { name, description, actions } = offer;
    const toolId = await ctx.db.insert('tools', {
      slug,
      name,
      description,
      ...webPageOf(offer),
      ownerId,
      connectorId,
      kind: 'intranet',
      status: 'active',
      allowGroups: true,
      logInputs: true,
    });
    for (const offered of actions) {
      await ctx.db.insert('actions', {
        ...offered,
        toolId,
        remoteName: offered.name,
        check: defaultCheck[offered.level],
        enabled: false,
      });
    }
    await turnOn(ctx, { toolId, offer, choices });
    await log(ctx, {
      kind: 'tool.added',
      actorId: admin._id,
      toolId,
      detail: `Added ${offer.name} through ${connector.name}, owned by ${owner.name}`,
    });
    return await added(toolId);
  },
});

function checkOffer({ slug, webUrl, actions }: Offer) {
  if (!SLUG.test(slug)) refuse(`"${slug}" can only have small letters, digits and dashes.`);
  if (webUrl !== undefined && !/^https?:\/\//.test(webUrl)) refuse(`The web address of ${slug} must start with http.`);
  if (actions.length > MAX_ACTIONS) refuse(`${slug} can have at most ${MAX_ACTIONS} actions.`);
  for (const { name, inputSchema } of actions) {
    if (!ACTION.test(name)) refuse(`"${name}" can only have small letters, digits and underscores.`);
    const parsed: { type?: unknown } = JSON.parse(inputSchema);
    if (parsed.type !== 'object') refuse(`The input of "${name}" must be an object.`);
  }
  if (new Set(actions.map(({ name }) => name)).size < actions.length) refuse(`${slug} has two actions with one name.`);
}

export const announce = mutation({
  args: { key: v.string(), offers },
  handler: async (ctx, { key, offers: next }): Promise<{ name: string; mcpAddress: string; added: string[] }> => {
    const connector = await connectorWith(ctx, key);
    next.forEach(checkOffer);
    if (new Set(next.map(({ slug }) => slug)).size < next.length) refuse('Two tools have the same name.');
    await ctx.db.patch('connectors', connector._id, { offers: next, lastSeenAt: Date.now(), keyUntil: undefined });
    for (const offer of next) {
      const tool = await toolCalled(ctx, offer.slug);
      if (!tool) continue;
      if (tool.connectorId === connector._id) {
        const before = connector.offers.find(({ slug }) => slug === offer.slug);
        await applyOffer(ctx, tool, offer, before);
      } else if (env.DEMO_JWKS && (await isFree(ctx, tool))) await relink(ctx, tool, connector._id, offer);
    }
    const added = (await toolsThrough(ctx, connector._id)).map(({ slug }) => slug);
    return { name: connector.name, mcpAddress: mcpAddress(), added };
  },
});

export const isSlugFree = query({
  args: { key: v.string(), slug: v.string() },
  handler: async (ctx, { key, slug }): Promise<boolean> => {
    const connector = await connectorWith(ctx, key);
    const tool = await toolCalled(ctx, slug);
    return !tool || tool.connectorId === connector._id || (await isFree(ctx, tool));
  },
});

export const heartbeat = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const connector = await connectorWith(ctx, key);
    await ctx.db.patch('connectors', connector._id, { lastSeenAt: Date.now() });
  },
});
