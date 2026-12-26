import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { mutation, query } from './_generated/server';
import { stopAgents } from './agentKeys';
import { joinGroup } from './lib/membership';
import { closeAnswered, waitingOf } from './lib/openAccess';
import { findPeople } from './lib/people';
import { personCard } from './lib/present';
import { refuse } from './lib/refuse';
import { handOver, handover, localGroups, ownedTools, successorFinder } from './lib/successors';
import { currentPerson, isOnlyAdmin, log, personWith, requireAdmin, requirePerson } from './lib/viewer';

const SEARCH_LIMIT = 20;
const MAX_FOUND = 100;
const MAX_NAME = 100;
const MAX_INVITED = 100;
const MAX_KEYS = 100;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  args: { text: v.string(), withPaused: v.optional(v.boolean()) },
  handler: async (ctx, { text, withPaused }) => {
    await requirePerson(ctx);
    return (await findPeople(ctx, { text, withPaused, limit: SEARCH_LIMIT })).map(personCard);
  },
});

export const fromList = query({
  args: { entries: v.array(v.string()) },
  handler: async (ctx, { entries }) => {
    await requirePerson(ctx);
    if (entries.length > MAX_INVITED) refuse(`Add at most ${MAX_INVITED} people at once.`);
    const lookUp = async (entry: string) => {
      if (EMAIL.test(entry)) return await personWith(ctx, entry.toLowerCase());
      const found = await findPeople(ctx, { text: entry, limit: SEARCH_LIMIT });
      const exact = found.filter(({ name }) => name.toLowerCase() === entry.toLowerCase());
      return exact.length === 1 ? exact[0] : null;
    };
    const rows = await Promise.all(entries.map(async (entry) => ({ entry, person: await lookUp(entry) })));
    return {
      people: rows.flatMap(({ person }) => (person?.status === 'active' ? [personCard(person)] : [])),
      missing: rows.flatMap(({ entry, person }) => (person?.status === 'active' ? [] : [entry])),
    };
  },
});

function adminCard(person: Doc<'people'>) {
  return {
    ...personCard(person),
    status: person.status,
    isAdmin: person.isAdmin,
    fromDirectory: person.directoryUserId !== undefined,
    signedIn: person.subject !== undefined,
  };
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const people = await ctx.db.query('people').take(1000);
    return people.map(adminCard).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const page = query({
  args: { text: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { text, paginationOpts }) => {
    await requireAdmin(ctx);
    if (text.trim()) {
      const found = await findPeople(ctx, { text, limit: MAX_FOUND, withPaused: true });
      return { page: found.map(adminCard), isDone: true, continueCursor: '' };
    }
    const people = await ctx.db.query('people').withIndex('by_name').paginate(paginationOpts);
    return { ...people, page: people.page.map(adminCard) };
  },
});

export const get = query({
  args: { personId: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const personId = ctx.db.normalizeId('people', args.personId);
    const person = personId && (await ctx.db.get('people', personId));
    return person && adminCard(person);
  },
});

async function admitByHand(ctx: MutationCtx, admin: Doc<'people'>, args: { email: string; name: string }) {
  const email = args.email.trim().toLowerCase();
  const name = args.name.trim().slice(0, MAX_NAME);
  if (!name) refuse(`Enter a name${email ? ` for ${email}` : ''}.`);
  if (!EMAIL.test(email)) refuse('Enter a full email address, like name@company.com.');
  const personId = await ctx.db.insert('people', { email, name, status: 'active', isAdmin: false });
  await log(ctx, { kind: 'person.changed', actorId: admin._id, personId, detail: 'Invited' });
  return personId;
}

export const invite = mutation({
  args: { email: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const known = await personWith(ctx, args.email.trim().toLowerCase());
    if (known) refuse(`${known.name} already has this email here.`);
    return await admitByHand(ctx, admin, args);
  },
});

export const known = query({
  args: { emails: v.array(v.string()) },
  handler: async (ctx, { emails }) => {
    await requireAdmin(ctx);
    const people = await Promise.all(emails.slice(0, MAX_INVITED).map((email) => personWith(ctx, email)));
    return people.filter((person) => person !== null).map(adminCard);
  },
});

export const inviteMany = mutation({
  args: { people: v.array(v.object({ email: v.string(), name: v.string() })), groupIds: v.array(v.id('groups')) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (args.people.length > MAX_INVITED) refuse(`Invite at most ${MAX_INVITED} people at once.`);
    const ids = new Set<Id<'people'>>();
    let invited = 0;
    for (const entry of args.people) {
      const existing = await personWith(ctx, entry.email.trim().toLowerCase());
      if (!existing) invited += 1;
      if (existing?.status !== 'suspended') ids.add(existing?._id ?? (await admitByHand(ctx, admin, entry)));
    }
    const people = (await Promise.all([...ids].map((id) => ctx.db.get('people', id)))).filter((each) => each !== null);
    for (const groupId of args.groupIds) {
      const group = await ctx.db.get('groups', groupId);
      if (group?.status !== 'active' || group.source !== 'local') refuse('One of these groups can’t be changed here.');
      await joinGroup(ctx, { actor: admin, group, people });
    }
    return { invited };
  },
});

async function aiAppsOf(ctx: QueryCtx, personId: Id<'people'>) {
  const keys = await ctx.db
    .query('agentKeys')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('revoked', false))
    .take(MAX_KEYS);
  const seen = await ctx.db
    .query('agentsSeen')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_KEYS);
  return keys.length + seen.filter(({ keyId }) => keyId === undefined).length;
}

export const leaving = query({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const admin = await requireAdmin(ctx);
    const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
    const { forTool, forGroup } = await successorFinder(ctx, admin);
    const tools = await ownedTools(ctx, personId);
    const groups = (await localGroups(ctx)).filter((group) => group.managerId === personId);
    return {
      tools: await Promise.all(tools.map((tool) => forTool(tool, person))),
      groups: await Promise.all(groups.map((group) => forGroup(group, person))),
      aiApps: await aiAppsOf(ctx, personId),
      requests: (await waitingOf(ctx, personId)).length,
    };
  },
});

async function change(
  ctx: MutationCtx,
  { admin, personId, ...wanted }: { admin: Doc<'people'>; personId: Id<'people'> } & Change,
) {
  const person = (await ctx.db.get('people', personId)) ?? refuse('This person no longer exists.');
  const losesAdmin = wanted.isAdmin === false || wanted.status === 'suspended';
  if (losesAdmin && (await isOnlyAdmin(ctx, person))) refuse('Make someone else an admin first.');
  const byHand = wanted.status === undefined ? {} : { suspendedByDirectory: undefined };
  await ctx.db.patch('people', personId, { ...wanted, ...byHand });
  const detail = [
    wanted.isAdmin === undefined ? null : wanted.isAdmin ? 'Made an admin' : 'No longer an admin',
    wanted.status === undefined ? null : wanted.status === 'active' ? 'Access resumed' : 'Access paused',
  ];
  await log(ctx, { kind: 'person.changed', actorId: admin._id, personId, detail: detail.filter(Boolean).join(', ') });
  if (wanted.status === 'suspended') await stopAgents(ctx, personId);
  if (wanted.status === 'active') await closeAnswered(ctx, await waitingOf(ctx, personId));
}

type Change = { isAdmin?: boolean; status?: Doc<'people'>['status'] };

export const pause = mutation({
  args: { personId: v.id('people'), handover },
  handler: async (ctx, { personId, handover: wanted }) => {
    const admin = await requireAdmin(ctx);
    if ([...wanted.tools, ...wanted.groups].some(({ next }) => next === personId)) {
      refuse('Choose someone else to take over.');
    }
    await handOver(ctx, admin, wanted);
    await change(ctx, { admin, personId, status: 'suspended' });
  },
});

export const update = mutation({
  args: {
    personId: v.id('people'),
    isAdmin: v.optional(v.boolean()),
    status: v.optional(v.union(v.literal('active'), v.literal('suspended'))),
  },
  handler: async (ctx, args) => await change(ctx, { admin: await requireAdmin(ctx), ...args }),
});
