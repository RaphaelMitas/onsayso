import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { ActionCtx, MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, internalQuery } from './_generated/server';
import { shutOut } from './agentKeys';
import { batches } from './lib/batches';
import { changed } from './lib/changeWords';
import { plural } from './lib/describe';
import { closeAnswered, waitingOf } from './lib/openAccess';
import { endingLostPasses } from './lib/passes';
import { refuse } from './lib/refuse';
import { loadSettings, saveSettings } from './lib/settings';
import { tell } from './lib/tell';
import { activeAdmins, isOnlyAdmin, log, personWith, requireAdmin } from './lib/viewer';
import { loadDirectories } from './lib/workosDirectory';

const PAGE = 1000;
const BATCH = 200;
const ALERT_AFTER_MS = 60 * 60_000;
const UNFINISHED = 'The last update from the company directory did not finish.';

type Member = { groupId: Id<'groups'>; personId: Id<'people'> };

const cursor = v.union(v.string(), v.null());

export const peoplePage = internalQuery({
  args: { cursor },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('people')
      .withIndex('by_directory_user', (q) => q.gt('directoryUserId', undefined))
      .paginate({ numItems: PAGE, cursor: args.cursor });
    const rows = page.map(({ _id, directoryId, directoryUserId, email, status }) => ({
      id: _id,
      directoryId,
      directoryUserId,
      email,
      status,
    }));
    return { rows, next: isDone ? null : continueCursor };
  },
});

export const groupsPage = internalQuery({
  args: { cursor },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('groups')
      .withIndex('by_external', (q) => q.gt('externalId', undefined))
      .paginate({ numItems: PAGE, cursor: args.cursor });
    const rows = page.map(({ _id, externalId, status }) => ({ id: _id, externalId, status }));
    return { rows, next: isDone ? null : continueCursor };
  },
});

export const membershipsPage = internalQuery({
  args: { cursor },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('memberships')
      .paginate({ numItems: PAGE, cursor: args.cursor });
    const rows = page.map(({ _id, groupId, personId }) => ({ id: _id, groupId, personId }));
    return { rows, next: isDone ? null : continueCursor };
  },
});

async function everyRow<T>(load: (cursor: string | null) => Promise<{ rows: T[]; next: string | null }>) {
  const rows: T[] = [];
  let next: string | null = null;
  do {
    const page = await load(next);
    rows.push(...page.rows);
    next = page.next;
  } while (next);
  return rows;
}

export const suspend = internalMutation({
  args: { personIds: v.array(v.id('people')) },
  handler: async (ctx, { personIds }) => {
    const kept: string[] = [];
    for (const personId of personIds) {
      const person = await ctx.db.get('people', personId);
      if (person?.status !== 'active') continue;
      if (await isOnlyAdmin(ctx, person)) {
        kept.push(person.name);
        continue;
      }
      await ctx.db.patch('people', personId, { status: 'suspended', suspendedByDirectory: true });
      await shutOut(ctx, personId);
      await log(ctx, { kind: 'person.changed', personId, detail: 'Left the company directory, access paused' });
    }
    return kept;
  },
});

async function makeWay(ctx: MutationCtx, former: Doc<'people'>) {
  await shutOut(ctx, former._id);
  await ctx.db.patch('people', former._id, {
    subject: undefined,
    directoryId: undefined,
    directoryUserId: undefined,
    suspendedByDirectory: undefined,
    isAdmin: false,
    email: `${former.email} (left)`,
  });
  const detail = 'This email belongs to someone else in the company directory now';
  await log(ctx, { kind: 'person.changed', personId: former._id, detail });
}

async function isFirstUpdate(ctx: QueryCtx) {
  return (await loadSettings(ctx)).directorySyncedAt === undefined;
}

export const savePeople = internalMutation({
  args: {
    users: v.array(
      v.object({
        personId: v.union(v.id('people'), v.null()),
        formerId: v.union(v.id('people'), v.null()),
        directoryId: v.string(),
        directoryUserId: v.string(),
        email: v.union(v.string(), v.null()),
        name: v.union(v.string(), v.null()),
        team: v.union(v.string(), v.null()),
      }),
    ),
  },
  handler: async (ctx, { users }) => {
    const isFirst = await isFirstUpdate(ctx);
    const saved: { directoryUserId: string; personId: Id<'people'> }[] = [];
    for (const { personId, formerId, directoryId, directoryUserId, email, name, team } of users) {
      const known = personId && (await ctx.db.get('people', personId));
      const holder = email === null ? null : await personWith(ctx, email);
      const hasLeft =
        holder?.status === 'suspended' &&
        (holder._id === formerId || (known !== null && holder.directoryUserId === undefined));
      if (hasLeft) await makeWay(ctx, holder);
      const sameEmail = hasLeft ? null : holder;
      const person = known ?? sameEmail;
      if (!person) {
        if (email === null) continue;
        const created = { directoryId, directoryUserId, email, name: name ?? email, team: team ?? undefined };
        const id = await ctx.db.insert('people', { ...created, status: 'active', isAdmin: false });
        saved.push({ directoryUserId, personId: id });
        if (!isFirst)
          await log(ctx, {
            kind: 'person.changed',
            personId: id,
            detail: `${created.name} is new in the company directory`,
          });
        continue;
      }
      if (!known && person._id === formerId) continue;
      saved.push({ directoryUserId, personId: person._id });
      const belongsToSomeoneElse = person.directoryUserId !== undefined && person.directoryUserId !== directoryUserId;
      if (!known && belongsToSomeoneElse) continue;
      const updated = {
        ...person,
        directoryId,
        directoryUserId,
        email: sameEmail && sameEmail._id !== person._id ? person.email : (email ?? person.email),
        name: name ?? person.name,
        team: team ?? person.team,
        status: person.suspendedByDirectory ? ('active' as const) : person.status,
        suspendedByDirectory: undefined,
      };
      if (JSON.stringify(updated) === JSON.stringify(person)) continue;
      await ctx.db.replace('people', person._id, updated);
      if (updated.status !== person.status) {
        const detail = 'Back in the company directory, access resumed';
        await log(ctx, { kind: 'person.changed', personId: person._id, detail });
        await closeAnswered(ctx, await waitingOf(ctx, person._id));
      }
    }
    return saved;
  },
});

export const saveGroups = internalMutation({
  args: { groups: v.array(v.object({ externalId: v.string(), name: v.string() })) },
  handler: async (ctx, { groups }) => {
    const isFirst = await isFirstUpdate(ctx);
    const saved: { externalId: string; groupId: Id<'groups'> }[] = [];
    for (const { externalId, name } of groups) {
      const existing = await ctx.db
        .query('groups')
        .withIndex('by_external', (q) => q.eq('externalId', externalId))
        .first();
      if (existing && (existing.name !== name || existing.status !== 'active')) {
        await ctx.db.patch('groups', existing._id, { name, status: 'active' });
        const details = [
          ...changed('Name of a group', `“${existing.name}”`, `“${name}”`),
          ...(existing.status === 'active' ? [] : [`${name} is back in the company directory`]),
        ];
        for (const detail of details) await log(ctx, { kind: 'group.changed', groupId: existing._id, detail });
      }
      const groupId =
        existing?._id ?? (await ctx.db.insert('groups', { externalId, name, source: 'directory', status: 'active' }));
      if (!existing && !isFirst) {
        await log(ctx, { kind: 'group.created', groupId, detail: `New group from the company directory: ${name}` });
      }
      saved.push({ externalId, groupId });
    }
    return saved;
  },
});

export const archive = internalMutation({
  args: { groupId: v.id('groups') },
  handler: async (ctx, { groupId }) => {
    const group = await ctx.db.get('groups', groupId);
    if (group?.status !== 'active') return;
    await endingLostPasses(ctx, async () => await ctx.db.patch('groups', groupId, { status: 'archived' }));
    await log(ctx, { kind: 'group.removed', groupId, detail: `${group.name} left the company directory` });
  },
});

async function logMember(ctx: MutationCtx, { groupId, personId }: Member, kind: 'group.joined' | 'group.left') {
  const person = await ctx.db.get('people', personId);
  const group = await ctx.db.get('groups', groupId);
  if (group?.status !== 'active' || !person) return;
  const verb = kind === 'group.joined' ? 'joined' : 'left';
  await log(ctx, {
    kind,
    groupId,
    personId,
    detail: `${person.name} ${verb} ${group.name}, says the company directory`,
  });
}

export const removeMembers = internalMutation({
  args: { membershipIds: v.array(v.id('memberships')) },
  handler: async (ctx, { membershipIds }) => {
    await endingLostPasses(ctx, async () => {
      for (const id of membershipIds) {
        const membership = await ctx.db.get('memberships', id);
        if (!membership) continue;
        await ctx.db.delete('memberships', id);
        await logMember(ctx, membership, 'group.left');
      }
    });
  },
});

export const addMembers = internalMutation({
  args: { members: v.array(v.object({ groupId: v.id('groups'), personId: v.id('people') })) },
  handler: async (ctx, { members }) => {
    const isFirst = await isFirstUpdate(ctx);
    for (const { groupId, personId } of members) {
      const existing = await ctx.db
        .query('memberships')
        .withIndex('by_group', (q) => q.eq('groupId', groupId).eq('personId', personId))
        .first();
      if (existing) continue;
      await ctx.db.insert('memberships', { groupId, personId });
      if (!isFirst) await logMember(ctx, { groupId, personId }, 'group.joined');
    }
    for (const personId of new Set(members.map((member) => member.personId))) {
      await closeAnswered(ctx, await waitingOf(ctx, personId));
    }
  },
});

export const note = internalMutation({
  args: {
    applied: v.union(v.object({ people: v.number(), groups: v.number() }), v.null()),
    problem: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { applied, problem }) => {
    if (!applied && problem !== null) {
      await saveSettings(ctx, { directoryError: problem });
      return await alertAdmins(ctx);
    }
    if (applied && (await isFirstUpdate(ctx))) {
      const detail = `First update from the company directory: ${plural(applied.people, 'person', 'people')} and ${plural(applied.groups, 'group', 'groups')}`;
      await log(ctx, { kind: 'settings.changed', detail });
    }
    await saveSettings(ctx, {
      directoryError: problem ?? undefined,
      directoryFailingSince: undefined,
      directoryAlertedAt: undefined,
      ...(applied ? { directorySyncedAt: Date.now() } : {}),
    });
  },
});

async function alertAdmins(ctx: MutationCtx) {
  const { directoryFailingSince: since, directoryAlertedAt, directoryError } = await loadSettings(ctx);
  if (since === undefined || directoryAlertedAt !== undefined || Date.now() - since < ALERT_AFTER_MS) return;
  await saveSettings(ctx, { directoryAlertedAt: Date.now() });
  const problem = directoryError ?? UNFINISHED;
  await log(ctx, { kind: 'settings.changed', detail: `The company directory has not updated for an hour: ${problem}` });
  await tell(ctx, await activeAdmins(ctx), {
    subject: 'The company directory has stopped updating',
    lines: [
      'People and groups have not been updated from the company directory for an hour.',
      'Until it works again, people who leave the company keep their access here. Pause them by hand.',
      'The app keeps trying every 10 minutes. You get no further email about this.',
    ],
    quote: { label: 'What went wrong:', text: problem },
    button: { label: 'Open the settings', path: '/settings' },
  });
}

export const begin = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { directoryFailingSince } = await loadSettings(ctx);
    if (directoryFailingSince === undefined) await saveSettings(ctx, { directoryFailingSince: Date.now() });
    else await alertAdmins(ctx);
  },
});

async function reconcile(ctx: ActionCtx) {
  const directories = await loadDirectories();
  const users = directories.flatMap((directory) => directory.users);
  const groups = directories.flatMap((directory) => directory.groups);
  const known = await everyRow((next) => ctx.runQuery(internal.directory.peoplePage, { cursor: next }));
  const knownGroups = await everyRow((next) => ctx.runQuery(internal.directory.groupsPage, { cursor: next }));
  if (directories.length === 0 && known.length === 0 && knownGroups.length === 0) {
    await ctx.runMutation(internal.directory.note, { applied: null, problem: null });
    return { people: 0, groups: 0 };
  }

  const activeIds = new Set(users.map((user) => user.directoryUserId));
  const gone = known.filter((person) => !activeIds.has(person.directoryUserId ?? ''));
  const byDirectoryUser = new Map(known.map((person) => [person.directoryUserId, person.id]));
  const goneByEmail = new Map(gone.map((person) => [person.email, person]));
  const matched = users.map((user) => {
    const knownId = byDirectoryUser.get(user.directoryUserId) ?? null;
    const former = goneByEmail.get(user.email ?? '');
    const hasMoved = !knownId && former && former.directoryId !== user.directoryId;
    return hasMoved
      ? { ...user, personId: former.id, formerId: null }
      : { ...user, personId: knownId, formerId: former?.id ?? null };
  });
  const returned = new Set(matched.map((user) => user.personId));
  const leaving = gone.filter((person) => person.status === 'active' && !returned.has(person.id));
  const currentGroups = new Set(groups.map((group) => group.externalId));
  const goneGroups = knownGroups.filter(
    (group) => group.status === 'active' && !currentGroups.has(group.externalId ?? ''),
  );

  if (leaving.length + goneGroups.length > 0) {
    if (directories.length === 0) refuse('WorkOS no longer has your company directory. Nothing was changed.');
    const empty = directories.find((directory) => directory.users.length === 0);
    if (empty) refuse(`The company directory "${empty.name}" is empty or not connected. Nothing was changed.`);
    if (groups.length === 0 && goneGroups.length > 0) {
      refuse('The company directory suddenly has no groups. Nothing was changed.');
    }
  }

  if (directories.length > 0 && users.length === 0 && known.length > 0) {
    refuse('The company directory suddenly has no people. Nothing was changed.');
  }

  const kept: string[] = [];
  for (const batch of batches(leaving, BATCH)) {
    kept.push(...(await ctx.runMutation(internal.directory.suspend, { personIds: batch.map((person) => person.id) })));
  }
  const personIds = new Map<string, Id<'people'>>();
  for (const batch of batches(matched, BATCH)) {
    const saved = await ctx.runMutation(internal.directory.savePeople, { users: batch });
    for (const { directoryUserId, personId } of saved) personIds.set(directoryUserId, personId);
  }

  for (const { id } of goneGroups) await ctx.runMutation(internal.directory.archive, { groupId: id });
  const groupIds = new Map<string, Id<'groups'>>();
  for (const batch of batches(groups, BATCH)) {
    const named = batch.map(({ externalId, name }) => ({ externalId, name }));
    const saved = await ctx.runMutation(internal.directory.saveGroups, { groups: named });
    for (const { externalId, groupId } of saved) groupIds.set(externalId, groupId);
  }

  await mirrorMembers(ctx, {
    groups: [...groupIds.values(), ...goneGroups.map((group) => group.id)],
    members: groups.flatMap(({ externalId, memberIds }) =>
      memberIds.flatMap((memberId) => {
        const groupId = groupIds.get(externalId);
        const personId = personIds.get(memberId);
        return groupId && personId ? [{ groupId, personId }] : [];
      }),
    ),
  });

  const problem = kept
    .map((name) => `${name} left the company directory but is the only admin. Make someone else an admin.`)
    .join(' ');
  const applied = { people: users.length, groups: groups.length };
  await ctx.runMutation(internal.directory.note, { applied, problem: problem || null });
  return applied;
}

async function mirrorMembers(ctx: ActionCtx, wanted: { groups: Id<'groups'>[]; members: Member[] }) {
  const keyOf = ({ groupId, personId }: Member) => `${groupId} ${personId}`;
  const mirrored = new Set(wanted.groups);
  const rows = await everyRow((next) => ctx.runQuery(internal.directory.membershipsPage, { cursor: next }));
  const current = rows.filter((row) => mirrored.has(row.groupId));
  const currentKeys = new Set(current.map(keyOf));
  const members = new Map(wanted.members.map((member) => [keyOf(member), member]));
  const extra = current.filter((row) => !members.has(keyOf(row)));
  const missing = [...members].flatMap(([key, member]) => (currentKeys.has(key) ? [] : [member]));
  for (const batch of batches(extra, BATCH)) {
    await ctx.runMutation(internal.directory.removeMembers, { membershipIds: batch.map((row) => row.id) });
  }
  for (const batch of batches(missing, BATCH)) {
    await ctx.runMutation(internal.directory.addMembers, { members: batch });
  }
}

async function syncDirectory(ctx: ActionCtx): Promise<{ people: number; groups: number }> {
  await ctx.runMutation(internal.directory.begin, {});
  try {
    return await reconcile(ctx);
  } catch (error) {
    const problem = error instanceof ConvexError ? String(error.data) : UNFINISHED;
    await ctx.runMutation(internal.directory.note, { applied: null, problem });
    throw error;
  }
}

export const sync = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    if (!env.DEMO_JWKS && env.WORKOS_API_KEY) await syncDirectory(ctx);
  },
});

export const admin = internalQuery({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return null;
  },
});

export const syncNow = action({
  args: {},
  handler: async (ctx): Promise<{ people: number; groups: number }> => {
    await ctx.runQuery(internal.directory.admin, {});
    if (env.DEMO_JWKS) refuse('The demo company has no company directory.');
    if (!env.WORKOS_API_KEY) refuse('The company directory is not set up yet. An admin has to add a WorkOS key.');
    return await syncDirectory(ctx);
  },
});
