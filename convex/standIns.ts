import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import { log, requirePerson, standInOf } from './lib/viewer';
import { whileAway } from './lib/whileAway';
import { ownerIsBack, standInNamed } from './notify';

const DAY = 24 * 60 * 60_000;
const MAX_DAYS = 180;
const MAX_AWAY = 100;

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const standIn = await standInOf(ctx, person);
    const away = await ctx.db
      .query('people')
      .withIndex('by_stand_in', (q) => q.eq('standIn.personId', person._id))
      .take(MAX_AWAY);
    const now = Date.now();
    return {
      standIn: standIn && person.standIn ? { name: standIn.name, until: person.standIn.until } : null,
      youDecideFor: away.flatMap(({ name, status, standIn: chosen }) =>
        status === 'active' && chosen && chosen.until > now ? [{ name, until: chosen.until }] : [],
      ),
    };
  },
});

export const report = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    return person.awaySince === undefined ? null : await whileAway(ctx, person, person.awaySince);
  },
});

export const reportRead = mutation({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    await ctx.db.patch('people', person._id, { awaySince: undefined });
  },
});

async function end(ctx: MutationCtx, person: Doc<'people'>, actorId?: Doc<'people'>['_id']) {
  if (!person.standIn) return;
  const standIn = await ctx.db.get('people', person.standIn.personId);
  const since = person.standIn.since ?? person.standIn.until - MAX_DAYS * DAY;
  const news = await whileAway(ctx, person, since);
  const awaySince = person.awaySince ?? (news ? since : undefined);
  await ctx.db.patch('people', person._id, { standIn: undefined, awaySince });
  if (news) await ownerIsBack(ctx, person, news);
  const detail = `${standIn?.name} no longer decides for ${person.name}`;
  await log(ctx, { kind: 'standin.changed', actorId, personId: person._id, detail });
}

export const set = mutation({
  args: { personId: v.id('people'), until: v.number() },
  handler: async (ctx, { personId, until }) => {
    const person = await requirePerson(ctx);
    const owned = await ctx.db
      .query('tools')
      .withIndex('by_owner', (q) => q.eq('ownerId', person._id))
      .first();
    if (!owned) refuse('Only people who own a tool need someone to decide for them.');
    if (personId === person._id) refuse('Choose someone else.');
    const standIn = await ctx.db.get('people', personId);
    if (standIn?.status !== 'active') refuse('Choose someone who is active.');
    const now = Date.now();
    if (until <= now) refuse('Choose a day that is not over yet.');
    if (until > now + MAX_DAYS * DAY) refuse('Choose a day within the next 6 months.');
    await ctx.db.patch('people', person._id, { standIn: { personId, until, since: person.standIn?.since ?? now } });
    await ctx.scheduler.runAt(until, internal.standIns.finish, { personId: person._id });
    await log(ctx, {
      kind: 'standin.changed',
      actorId: person._id,
      personId,
      detail: `${standIn.name} decides for ${person.name} until ${new Date(until - DAY / 2).toISOString().slice(0, 10)}`,
    });
    await standInNamed(ctx, person, standIn, until);
  },
});

export const clear = mutation({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    await end(ctx, person, person._id);
  },
});

export const finish = internalMutation({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const person = await ctx.db.get('people', personId);
    if (person?.standIn && person.standIn.until <= Date.now()) await end(ctx, person);
  },
});
