import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { peopleWords } from './lib/describe';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import { otherAdmins, tell } from './lib/tell';
import { log, requireAdmin, requirePerson } from './lib/viewer';

const MAX_TEXT = 300;
const MAX_WAITING = 200;
const MAX_ANSWERED = 100;
const MAX_PER_PERSON = 5;
const NEWS_MS = 3 * 24 * 60 * 60_000;

const everyoneOf = (wish: Doc<'wishes'>) => [wish.personId, ...wish.supporters];

async function wishesThat(ctx: QueryCtx, status: Doc<'wishes'>['status'], limit: number) {
  return await ctx.db
    .query('wishes')
    .withIndex('by_status', (q) => q.eq('status', status))
    .order('desc')
    .take(limit);
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requirePerson(ctx);
    const card = async (wish: Doc<'wishes'>) => {
      const people = everyoneOf(wish);
      const tool = wish.toolId && (await ctx.db.get('tools', wish.toolId));
      return {
        id: wish._id,
        text: wish.text,
        status: wish.status,
        note: wish.note ?? null,
        tool: tool ? { slug: tool.slug, name: tool.name } : null,
        askedAt: wish._creationTime,
        answeredBy: await nameOf(ctx, wish.answeredBy),
        isMine: people.includes(viewer._id),
        people: people.length,
        names: viewer.isAdmin ? await Promise.all(people.map(async (id) => (await nameOf(ctx, id)) ?? '')) : null,
      };
    };
    const waiting = await wishesThat(ctx, 'waiting', MAX_WAITING);
    const answered = [
      ...(await wishesThat(ctx, 'added', MAX_ANSWERED)),
      ...(await wishesThat(ctx, 'declined', MAX_ANSWERED)),
    ].filter((wish) => viewer.isAdmin || everyoneOf(wish).includes(viewer._id));
    return {
      answeredBy: (await otherAdmins(ctx, [viewer._id])).map(({ name }) => name),
      waiting: await Promise.all(waiting.map(card)),
      answered: (await Promise.all(answered.map(card))).sort((a, b) => b.askedAt - a.askedAt),
    };
  },
});

export const news = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const answered = await ctx.db
      .query('wishes')
      .withIndex('by_answer', (q) => q.gt('answeredAt', Date.now() - NEWS_MS))
      .order('desc')
      .take(MAX_ANSWERED);
    const unseen = answered.filter(
      (wish) =>
        everyoneOf(wish).includes(person._id) && wish.answeredBy !== person._id && !wish.seenBy?.includes(person._id),
    );
    return await Promise.all(
      unseen.map(async (wish) => {
        const tool = wish.toolId && (await ctx.db.get('tools', wish.toolId));
        return {
          id: wish._id,
          text: wish.text,
          note: wish.note ?? null,
          tool: tool ? { slug: tool.slug, name: tool.name } : null,
          answeredBy: await nameOf(ctx, wish.answeredBy),
        };
      }),
    );
  },
});

export const seen = mutation({
  args: { wishId: v.id('wishes') },
  handler: async (ctx, { wishId }) => {
    const person = await requirePerson(ctx);
    const wish = await ctx.db.get('wishes', wishId);
    const seenBy = wish?.seenBy ?? [];
    if (!wish || !everyoneOf(wish).includes(person._id) || seenBy.includes(person._id)) return;
    await ctx.db.patch('wishes', wishId, { seenBy: [...seenBy, person._id] });
  },
});

export const make = mutation({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    const person = await requirePerson(ctx);
    const text = args.text.trim().slice(0, MAX_TEXT);
    if (!text) refuse('Say what you need, and what for.');
    const waiting = await wishesThat(ctx, 'waiting', MAX_WAITING);
    if (waiting.length === MAX_WAITING) refuse('A lot of wishes are waiting already. Ask an admin directly.');
    if (waiting.filter((wish) => wish.personId === person._id).length >= MAX_PER_PERSON) {
      refuse(`${MAX_PER_PERSON} of your wishes are still waiting. Take one back first.`);
    }
    const wishId = await ctx.db.insert('wishes', { text, personId: person._id, supporters: [], status: 'waiting' });
    await log(ctx, {
      kind: 'wish.made',
      actorId: person._id,
      personId: person._id,
      detail: `Asked for a new tool: ${text}`,
    });
    await tell(ctx, await otherAdmins(ctx, [person._id]), {
      subject: `${person.name} needs a tool you don’t have yet`,
      lines: [`${person.name} asks for a tool that is not here yet.`],
      quote: { label: 'What it is for:', text },
      button: { label: 'Answer', path: '/wishes' },
    });
    return wishId;
  },
});

async function requireWaiting(ctx: QueryCtx, wishId: Id<'wishes'>) {
  const wish = await ctx.db.get('wishes', wishId);
  if (wish?.status !== 'waiting') refuse('Someone already answered this wish.');
  return wish;
}

export const join = mutation({
  args: { wishId: v.id('wishes') },
  handler: async (ctx, { wishId }) => {
    const person = await requirePerson(ctx);
    const wish = await requireWaiting(ctx, wishId);
    if (everyoneOf(wish).includes(person._id)) return;
    await ctx.db.patch('wishes', wishId, { supporters: [...wish.supporters, person._id] });
  },
});

export const takeBack = mutation({
  args: { wishId: v.id('wishes') },
  handler: async (ctx, { wishId }) => {
    const person = await requirePerson(ctx);
    const wish = await requireWaiting(ctx, wishId);
    const [first, ...others] = everyoneOf(wish).filter((id) => id !== person._id);
    if (first) await ctx.db.patch('wishes', wishId, { personId: first, supporters: others });
    else await ctx.db.delete('wishes', wishId);
  },
});

const answer = v.union(
  v.object({ type: v.literal('added'), toolId: v.id('tools'), note: v.optional(v.string()) }),
  v.object({ type: v.literal('declined'), note: v.string() }),
);

async function tellAnswer(ctx: MutationCtx, admin: Doc<'people'>, wish: Doc<'wishes'>, tool: Doc<'tools'> | null) {
  const people = await Promise.all(everyoneOf(wish).map((id) => ctx.db.get('people', id)));
  const message = {
    subject: tool ? `${tool.name} is here now` : `${admin.name} answered your wish for a tool`,
    lines: [
      `You asked for: ${wish.text}`,
      tool ? `${admin.name} says ${tool.name} does this. You can ask for access there.` : 'It will not be added.',
    ],
    quote: wish.note ? { label: `${admin.name} wrote:`, text: wish.note } : undefined,
    button: tool
      ? { label: `See ${tool.name}`, path: `/tools/${tool.slug}` }
      : { label: 'See your wishes', path: '/wishes' },
  };
  for (const person of people) {
    if (person?.status === 'active' && person._id !== admin._id) await tell(ctx, [person], message);
  }
}

export const decide = mutation({
  args: { wishId: v.id('wishes'), answer },
  handler: async (ctx, { wishId, answer: given }) => {
    const admin = await requireAdmin(ctx);
    const wish = await requireWaiting(ctx, wishId);
    const note = given.note?.trim().slice(0, MAX_TEXT) || undefined;
    if (given.type === 'declined' && !note) refuse('Say why not, or what to use instead.');
    const tool = given.type === 'added' ? await ctx.db.get('tools', given.toolId) : null;
    if (given.type === 'added' && tool?.status !== 'active') refuse('Choose a tool that is on.');
    const change = { status: given.type, note, toolId: tool?._id, answeredBy: admin._id, answeredAt: Date.now() };
    await ctx.db.patch('wishes', wishId, change);
    await log(ctx, {
      kind: 'wish.answered',
      actorId: admin._id,
      personId: wish.personId,
      toolId: tool?._id,
      detail: `Answered the wish of ${peopleWords(everyoneOf(wish).length)}, "${wish.text}": ${tool ? tool.name : `no, ${note}`}`,
    });
    await tellAnswer(ctx, admin, { ...wish, ...change }, tool);
  },
});
