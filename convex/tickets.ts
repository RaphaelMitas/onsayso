import { v } from 'convex/values';
import { internal } from './_generated/api';
import { action, env, internalMutation, internalQuery } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import type { Level } from './lib/access';
import { levelOn } from './lib/access';
import { DEMO_DOCK } from './lib/demoCompany';
import { browser, countCall, recordCall } from './lib/gateway';
import { appLink } from './lib/links';
import { refuse } from './lib/refuse';
import { hashOf, newSecret } from './lib/secrets';
import { log, personWith, requirePerson, requireToolRunner } from './lib/viewer';

const TICKET_MS = 60_000;

export const open = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<{ url: string }> => {
    const ticket = newSecret('once');
    const page = await ctx.runMutation(internal.tickets.issue, { toolId, hash: await hashOf(ticket) });
    if (!page.takesTicket) return { url: page.url };
    const url = new URL(page.url);
    url.searchParams.set('ticket', ticket);
    return { url: url.toString() };
  },
});

export const issue = internalMutation({
  args: { toolId: v.id('tools'), hash: v.string() },
  handler: async (ctx, { toolId, hash }) => {
    const person = await requirePerson(ctx);
    const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
    if (!(await levelOn(ctx, person, tool))) refuse(`${tool.name} is not open for you.`);
    const url = tool.webUrl ?? (tool.kind === 'sample' ? appLink(`/sample/${tool.slug}`) : null);
    if (tool.browser === 'none' || !url) refuse(`${tool.name} has no web page yet.`);
    const takesTicket = tool.browser === 'linked';
    if (takesTicket) {
      await ctx.db.insert('tickets', { hash, personId: person._id, toolId, expiresAt: Date.now() + TICKET_MS });
    }
    const callId = await recordCall(ctx, {
      personId: person._id,
      tool,
      title: 'Opened in the browser',
      agent: browser,
      door: 'browser',
      status: 'done',
    });
    await countCall(ctx, callId);
    return { url, takesTicket };
  },
});

export const createToolKey = action({
  args: { toolId: v.id('tools') },
  handler: async (ctx, { toolId }): Promise<{ key: string }> => {
    const key = newSecret('klt');
    await ctx.runMutation(internal.tickets.saveToolKey, { toolId, keyHash: await hashOf(key) });
    return { key };
  },
});

export const saveToolKey = internalMutation({
  args: { toolId: v.id('tools'), keyHash: v.string() },
  handler: async (ctx, { toolId, keyHash }) => {
    const { person, tool } = await requireToolRunner(ctx, toolId);
    if (env.DEMO_JWKS && tool.slug === DEMO_DOCK) refuse('The demo needs the key this tool has.');
    await ctx.db.patch('tools', toolId, { keyHash });
    await log(ctx, {
      kind: 'tool.changed',
      actorId: person._id,
      toolId,
      detail: 'Made a new key for the web page. The old one stopped working',
    });
  },
});

export const toolWithKey = internalQuery({
  args: { hash: v.string() },
  handler: async (ctx, { hash }) => {
    const tool = await ctx.db
      .query('tools')
      .withIndex('by_key', (q) => q.eq('keyHash', hash))
      .unique();
    return tool && tool._id;
  },
});

export async function takeTicket(ctx: MutationCtx, hash: string, isFor: (tool: Doc<'tools'>) => boolean) {
  const ticket = await ctx.db
    .query('tickets')
    .withIndex('by_hash', (q) => q.eq('hash', hash))
    .unique();
  const tool = ticket && (await ctx.db.get('tools', ticket.toolId));
  if (!tool || !isFor(tool)) return null;
  await ctx.db.delete('tickets', ticket._id);
  return ticket.expiresAt > Date.now() ? { personId: ticket.personId, tool } : null;
}

export const redeem = internalMutation({
  args: { toolId: v.id('tools'), hash: v.string() },
  handler: async (ctx, { toolId, hash }) => {
    const taken = await takeTicket(ctx, hash, (tool) => tool._id === toolId);
    const person = taken && (await ctx.db.get('people', taken.personId));
    const level = person && (await levelOn(ctx, person, taken.tool));
    return level && { person: { email: person.email, name: person.name }, level };
  },
});

export const levelFor = internalQuery({
  args: { toolId: v.id('tools'), email: v.string() },
  handler: async (ctx, { toolId, email }): Promise<Level | null> => {
    const person = await personWith(ctx, email.trim().toLowerCase());
    const tool = await ctx.db.get('tools', toolId);
    return person && tool ? await levelOn(ctx, person, tool) : null;
  },
});
