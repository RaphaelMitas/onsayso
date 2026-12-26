import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, internalMutation, mutation, query } from './_generated/server';
import { covers, levelOn } from './lib/access';
import { agoWords } from './lib/describe';
import { browser, countSoon, recordCall, ruleOn } from './lib/gateway';
import type { ActionInput } from './lib/input';
import { fieldsOf, inputProblem, readInput } from './lib/input';
import type { Outcome } from './lib/outcome';
import { refuse } from './lib/refuse';
import { hashOf, newSecret } from './lib/secrets';
import { takeTicket } from './tickets';
import { actionsOf } from './tools';

const SESSION_MS = 60 * 60_000;
const MAX_RECORDS = 500;
const CLOSED = 'This tool is no longer open for you.';

type Job = {
  person: Doc<'people'>;
  records: Doc<'sampleRecords'>[];
  text: (name: string) => string;
  add: (title: string, detail: string) => Promise<void>;
  change: (id: Id<'sampleRecords'>, detail: string) => Promise<void>;
};

const said = (text: string): Outcome => ({ ok: true, text });
const cannot = (problem: string): Outcome => ({ ok: false, problem });
const listed = (records: Doc<'sampleRecords'>[]) =>
  records.map(({ title, detail }) => `${title}: ${detail}`).join('\n');
const has = (text: string, part: string) => text.toLowerCase().includes(part.trim().toLowerCase());
const centsIn = (detail: string) => Math.round(Number(/(\d+(?:\.\d+)?) euros/.exec(detail)?.[1] ?? 0) * 100);
const makerIn = (detail: string) => /made by (.+)\.$/.exec(detail)?.[1] ?? 'someone';
const euros = (cents: number) => `${(cents / 100).toFixed(2)} euros`;

export function refundsOf(records: Doc<'sampleRecords'>[], ride: string) {
  return records.filter(({ title, detail }) => title === ride && detail.startsWith('Refund'));
}

const work: Record<string, Record<string, (job: Job) => Promise<Outcome>>> = {
  tickets: {
    find_tickets: async ({ records, text }) =>
      said(listed(records.filter(({ title }) => has(title, text('words')))) || 'No tickets with these words.'),
    create_ticket: async ({ add, text, person }) => {
      await add(text('title'), text('detail') || `Reported by ${person.name}.`);
      return said(`Created the ticket "${text('title')}".`);
    },
  },
  rider: {
    find_ride: async ({ records, text }) =>
      said(listed(records.filter(({ title }) => title === text('ride').trim())) || `No ride ${text('ride')}.`),
    edit_rider_email: async ({ records, text, add, change }) => {
      const rider = text('rider').trim();
      if (!rider || !records.some(({ title, detail }) => title === rider || detail.startsWith(`${rider},`))) {
        return cannot(`There is no rider called ${rider}.`);
      }
      const contact = records.find(({ title }) => title === rider);
      if (contact) await change(contact._id, `Email ${text('email')}`);
      else await add(rider, `Email ${text('email')}`);
      return said(`The email of ${rider} is now ${text('email')}.`);
    },
  },
  billing: {
    find_payment: async ({ records, text }) =>
      said(
        listed(records.filter(({ title }) => title === text('ride').trim())) || `No payment for ride ${text('ride')}.`,
      ),
    create_refund: async ({ records, text, add, person }) => {
      const ride = text('ride').trim();
      const rider = text('rider').trim();
      const forRide = records.filter(({ title }) => title === ride);
      const payment = forRide.find(({ detail }) => detail.startsWith(`${rider},`));
      if (!rider || !payment) return cannot(`There is no payment by ${rider} for ride ${ride}.`);
      if (!/^\d+([.,]\d{1,2})?$/.test(text('amount').trim())) return cannot('Give the amount like 14.20.');
      const wanted = Math.round(Number(text('amount').trim().replace(',', '.')) * 100);
      const [earlier] = refundsOf(records, ride);
      if (earlier) {
        const { detail, _creationTime } = earlier;
        return cannot(
          `Ride ${ride} was already refunded by ${makerIn(detail)} ${agoWords(_creationTime)}: ${euros(centsIn(detail))}.`,
        );
      }
      const paid = centsIn(payment.detail);
      if (wanted <= 0 || wanted > paid) return cannot(`Ride ${ride} cost ${euros(paid)}, so a refund can’t be more.`);
      await add(ride, `Refund of ${euros(wanted)} to ${rider}, made by ${person.name}.`);
      return said(`Refunded ${euros(wanted)} to ${rider} for ride ${ride}.`);
    },
  },
  dock: {
    dock_status: async ({ records, text }) =>
      said(listed(records.filter(({ title }) => title === text('dock').trim())) || `There is no dock ${text('dock')}.`),
    restart_dock: async ({ records, text, change, person }) => {
      const dock = records.find(({ title }) => title === text('dock').trim());
      if (!dock) return cannot(`There is no dock ${text('dock')}.`);
      const [place] = dock.detail.split(',');
      await change(dock._id, `${place}, online, locks correctly. Restarted by ${person.name}.`);
      return said(`Dock ${dock.title} was restarted and is online.`);
    },
  },
  stock: {
    find_part: async ({ records, text }) =>
      said(listed(records.filter(({ title }) => has(title, text('part')))) || `No part called ${text('part')}.`),
    book_part: async ({ records, text, change }) => {
      const part = records.find(({ title }) => title.toLowerCase() === text('part').trim().toLowerCase());
      if (!part) return cannot(`There is no part called ${text('part')}.`);
      const amount = Number(text('amount'));
      const left = Number.parseInt(part.detail, 10);
      if (!Number.isInteger(amount) || amount === 0) return cannot('Give a whole number, negative to take out.');
      if (left + amount < 0) return cannot(`There are only ${left} left.`);
      await change(part._id, part.detail.replace(/^\d+/, String(left + amount)));
      return said(`${part.title}: ${left + amount} left.`);
    },
  },
};

export async function recordsOf(ctx: QueryCtx, slug: string) {
  return await ctx.db
    .query('sampleRecords')
    .withIndex('by_slug', (q) => q.eq('slug', slug))
    .order('desc')
    .take(MAX_RECORDS);
}

type Task = { person: Doc<'people'>; slug: string; remoteName: string; input: ActionInput };

async function carryOutWith(
  ctx: QueryCtx,
  { person, slug, remoteName, input }: Task,
  writes: Pick<Job, 'add' | 'change'>,
): Promise<Outcome> {
  const act = work[slug]?.[remoteName];
  if (!act) return cannot('This sample tool cannot do that.');
  return await act({
    person,
    records: await recordsOf(ctx, slug),
    text: (name) => String(input[name] ?? ''),
    ...writes,
  });
}

async function perform(ctx: MutationCtx, task: Task) {
  return await carryOutWith(ctx, task, {
    add: async (title, detail) => void (await ctx.db.insert('sampleRecords', { slug: task.slug, title, detail })),
    change: (id, detail) => ctx.db.patch('sampleRecords', id, { detail }),
  });
}

const leaveAsIs = async () => undefined;

export async function foreseenProblem(
  ctx: QueryCtx,
  args: { person: Doc<'people'>; tool: Doc<'tools'>; action: Doc<'actions'>; input: string },
) {
  const { person, tool, action, input } = args;
  if (tool.kind !== 'sample') return null;
  const task = { person, slug: tool.slug, remoteName: action.remoteName, input: readInput(input) };
  const outcome = await carryOutWith(ctx, task, { add: leaveAsIs, change: leaveAsIs });
  return outcome.ok ? null : outcome.problem;
}

export const run = internalMutation({
  args: { personId: v.id('people'), toolId: v.id('tools'), remoteName: v.string(), input: v.string() },
  handler: async (ctx, { personId, toolId, remoteName, input }): Promise<Outcome> => {
    const person = await ctx.db.get('people', personId);
    const tool = await ctx.db.get('tools', toolId);
    if (!person || !tool) return cannot('This tool no longer exists.');
    return await perform(ctx, { person, slug: tool.slug, remoteName, input: readInput(input) });
  },
});

const sessionHash = (session: string) => hashOf(`sample page ${session}`);

export const enter = action({
  args: { slug: v.string(), ticket: v.string() },
  handler: async (ctx, { slug, ticket }): Promise<{ session: string } | null> => {
    const session = newSecret('page');
    const opened = await ctx.runMutation(internal.samples.startSession, {
      slug,
      ticketHash: await hashOf(ticket),
      hash: await sessionHash(session),
    });
    return opened ? { session } : null;
  },
});

export const startSession = internalMutation({
  args: { slug: v.string(), ticketHash: v.string(), hash: v.string() },
  handler: async (ctx, { slug, ticketHash, hash }) => {
    const taken = await takeTicket(ctx, ticketHash, (tool) => tool.kind === 'sample' && tool.slug === slug);
    if (!taken) return false;
    const expiresAt = Date.now() + SESSION_MS;
    const { personId, tool } = taken;
    const sessionId = await ctx.db.insert('tickets', { hash, personId, toolId: tool._id, expiresAt });
    await ctx.scheduler.runAt(expiresAt, internal.samples.endSession, { sessionId });
    return true;
  },
});

export const endSession = internalMutation({
  args: { sessionId: v.id('tickets') },
  handler: async (ctx, { sessionId }) => {
    if (await ctx.db.get('tickets', sessionId)) await ctx.db.delete('tickets', sessionId);
  },
});

async function visitor(ctx: QueryCtx, slug: string, session: string) {
  const hash = await sessionHash(session);
  const found = await ctx.db
    .query('tickets')
    .withIndex('by_hash', (q) => q.eq('hash', hash))
    .unique();
  const person = found && (await ctx.db.get('people', found.personId));
  const tool = found && (await ctx.db.get('tools', found.toolId));
  if (!person || tool?.slug !== slug) return null;
  const level = await levelOn(ctx, person, tool);
  return level && { person, tool, level };
}

export const page = query({
  args: { slug: v.string(), session: v.string() },
  handler: async (ctx, { slug, session }) => {
    const found = await visitor(ctx, slug, session);
    if (!found) return null;
    const { person, tool, level } = found;
    const actions = (await actionsOf(ctx, tool._id)).filter(
      (candidate) => candidate.enabled && candidate.level === 'change' && covers(level, candidate.level),
    );
    return {
      tool: { name: tool.name, description: tool.description },
      person: person.name,
      level,
      records: (await recordsOf(ctx, slug)).map(({ _id, title, detail }) => ({ id: _id, title, detail })),
      actions: actions.map(({ _id, title, inputSchema }) => ({ id: _id, title, fields: fieldsOf(inputSchema) })),
    };
  },
});

export const act = mutation({
  args: { slug: v.string(), session: v.string(), actionId: v.id('actions'), input: v.string() },
  handler: async (ctx, { slug, session, actionId, input }): Promise<Outcome> => {
    const found = (await visitor(ctx, slug, session)) ?? refuse(CLOSED);
    const { person, tool } = found;
    const chosen = await ctx.db.get('actions', actionId);
    if (chosen?.toolId !== tool._id) refuse('This action no longer exists.');
    const rule = await ruleOn(ctx, { personId: person._id, actionId, door: 'browser' });
    if (!rule.allowed) return { ok: false, problem: rule.problem };
    const problem = inputProblem(chosen.inputSchema, input);
    if (problem) return { ok: false, problem };
    const result = await perform(ctx, { person, slug, remoteName: chosen.remoteName, input: readInput(input) });
    const callId = await recordCall(ctx, {
      personId: person._id,
      tool,
      action: chosen,
      agent: browser,
      door: 'browser',
      input,
      status: result.ok ? 'done' : 'failed',
      problem: result.ok ? undefined : result.problem,
    });
    await countSoon(ctx, callId);
    return result;
  },
});
