import { internal } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Level, Roster, Subject } from './access';
import { activePeople, covers, grantsOn, levelsWith, peopleIn } from './access';
import { factsOf, gapsIn, readInput } from './input';
import { maskedInput } from './mask';
import { passFrom } from './passes';
import { nameOf } from './present';

export const UNDO_MS = 10 * 60_000;
const MAX_EARLIER = 20;
const MAX_MEMBERS = 200;

export type Asked = { request: Doc<'requests'>; tool: Doc<'tools'>; person: Doc<'people'> };

export const versionOf = (request: Doc<'requests'>) => request.earlier?.length ?? 0;

export const awaitsAnswer = ({ status, question }: Doc<'requests'>) =>
  status === 'waiting' && question !== undefined && question.answer === undefined;

export async function forgetAttemptLater(ctx: MutationCtx, requestId: Doc<'requests'>['_id']) {
  await ctx.scheduler.runAfter(UNDO_MS, internal.requests.forgetAttempt, { requestId });
}

export function reasonsOf(request: Doc<'requests'>) {
  const entries = [...(request.earlier ?? []), { ...request, at: request._creationTime }];
  const told = entries.map(({ reason, agent }, index) => ({
    reason,
    agent: agent ?? null,
    at: index === 0 ? request._creationTime : entries[index - 1].at,
  }));
  return told.filter(({ reason }, index) => told.findIndex((each) => each.reason === reason) === index).reverse();
}

export async function attemptOf(ctx: QueryCtx, { attempt }: Doc<'requests'>) {
  const action = attempt && (await ctx.db.get('actions', attempt.actionId));
  if (!action) return null;
  const input = attempt.input ? readInput(attempt.input) : null;
  const missing = input ? gapsIn(action.inputSchema, attempt.input) : [];
  const isSomethingKnown = input !== null && (missing.length === 0 || Object.keys(input).length > 0);
  return {
    label: attempt.label,
    facts: [
      ...(input ? factsOf(action.inputSchema, maskedInput(input)) : []),
      ...missing.map(({ label }) => ({ label, value: 'not known yet' })),
    ],
    missing: missing.map(({ label }) => label.toLowerCase()),
    needsOk: action.check !== 'run' || missing.length > 0,
    canOnce: isSomethingKnown && action.enabled && action.check !== 'people',
  };
}

export async function passOf(ctx: QueryCtx, request: Doc<'requests'>) {
  if (!request.openedOnce) return null;
  const pass = await passFrom(ctx, request._id);
  if (!pass) return 'gone' as const;
  return pass.usedAt === undefined ? ('ready' as const) : ('used' as const);
}

export async function peopleHere(ctx: QueryCtx) {
  const people = await activePeople(ctx);
  const roster: Roster = { active: new Set(people.map((person) => person._id)), groups: new Map() };
  return { people, roster };
}

export type PeopleHere = Awaited<ReturnType<typeof peopleHere>>;

export async function membersOf(ctx: QueryCtx, who: Subject, { people, roster }: PeopleHere) {
  const members = await peopleIn(ctx, who, roster);
  return people
    .filter((person) => members.has(person._id))
    .slice(0, MAX_MEMBERS)
    .map(({ name, team }) => ({ name, team: team ?? null }));
}

async function decidedBefore(ctx: QueryCtx, { request, tool, person }: Asked, held: Level | null) {
  const requests = await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id).eq('toolId', tool._id))
    .order('desc')
    .take(MAX_EARLIER);
  const last = requests.find(
    ({ _id, status }) => _id !== request._id && (status === 'approved' || status === 'declined'),
  );
  if (!last) return null;
  return {
    status: last.status,
    by: await nameOf(ctx, last.decidedBy),
    at: last.decidedAt ?? last._creationTime,
    note: last.note ?? null,
    once: last.openedOnce === true,
    level: last.openedLevel ?? last.level,
    isClosed: !covers(held, last.openedLevel ?? last.level),
  };
}

export async function factsFor(ctx: QueryCtx, asked: Asked, here: PeopleHere) {
  const { request, tool, person } = asked;
  const levels = await levelsWith(ctx, await grantsOn(ctx, tool._id), here.roster);
  const others = here.people.filter(({ _id }) => _id !== person._id);
  const mates = others.filter(({ team }) => team !== undefined && team === person.team);
  const having = (people: Doc<'people'>[]) =>
    people.filter(({ _id }) => covers(levels.get(_id) ?? null, request.level)).length;
  return {
    before: await decidedBefore(ctx, asked, levels.get(person._id) ?? null),
    team: person.team && mates.length > 0 ? { name: person.team, others: mates.length, have: having(mates) } : null,
    have: having(others),
  };
}
