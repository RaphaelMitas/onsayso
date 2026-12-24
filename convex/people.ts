import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { activePeople } from './lib/access';
import { personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { currentPerson, isOnlyAdmin, log, requireAdmin, requirePerson } from './lib/viewer';

const SEARCH_LIMIT = 20;

export const me = query({
  args: {},
  handler: async (ctx) => {
    const person = await currentPerson(ctx);
    if (!person) return null;
    const owned = await ctx.db
      .query('tools')
      .withIndex('by_owner', (q) => q.eq('ownerId', person._id))
      .first();
    const key = await ctx.db
      .query('agentKeys')
      .withIndex('by_person', (q) => q.eq('personId', person._id).eq('revoked', false))
      .first();
    const call = await ctx.db
      .query('calls')
      .withIndex('by_person', (q) => q.eq('personId', person._id))
      .first();
    return {
      ...personCard(person),
      isAdmin: person.isAdmin,
      ownsTools: owned !== null,
      hasAgent: key !== null || call !== null,
    };
  },
});

export const search = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    await requirePerson(ctx);
    const people = text.trim()
      ? await ctx.db
          .query('people')
          .withSearchIndex('search_name', (q) => q.search('name', text).eq('status', 'active'))
          .take(SEARCH_LIMIT)
      : (await activePeople(ctx)).slice(0, SEARCH_LIMIT);
    return people.map(personCard);
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const people = await ctx.db.query('people').take(1000);
    return people
      .map((person) => ({
        ...personCard(person),
        status: person.status,
        isAdmin: person.isAdmin,
        fromDirectory: person.directoryUserId !== undefined,
        signedIn: person.subject !== undefined,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const update = mutation({
  args: {
    personId: v.id('people'),
    isAdmin: v.optional(v.boolean()),
    status: v.optional(v.union(v.literal('active'), v.literal('suspended'))),
  },
  handler: async (ctx, { personId, ...change }) => {
    const admin = await requireAdmin(ctx);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const losesAdmin = change.isAdmin === false || change.status === 'suspended';
    if (losesAdmin && (await isOnlyAdmin(ctx, person))) refuse('Make someone else an admin first.');
    const byHand = change.status === undefined ? {} : { suspendedByDirectory: undefined };
    await ctx.db.patch('people', personId, { ...change, ...byHand });
    const detail = [
      change.isAdmin === undefined ? null : change.isAdmin ? 'Made an admin' : 'No longer an admin',
      change.status === undefined ? null : change.status === 'active' ? 'Access resumed' : 'Access paused',
    ];
    await log(ctx, { kind: 'person.changed', actorId: admin._id, personId, detail: detail.filter(Boolean).join(', ') });
  },
});
