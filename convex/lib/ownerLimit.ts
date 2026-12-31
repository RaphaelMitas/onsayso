import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { ActionInput } from './input';
import { fieldsOf, readInput } from './input';
import type { Limit, Use } from './limitRule';
import {
  amountOf,
  amountWords,
  forSame,
  judgePast,
  LIMIT_WINDOW_MS,
  limitFieldsOf,
  overLimit,
  overWords,
  startLimit,
  sumWords,
  unitOf,
  USES_JUDGED,
  whomFieldsOf,
} from './limitRule';
import { maskedInput } from './mask';
import { fold } from './matching';
import { MAX_REQUESTS, waitingOn } from './openAccess';
import { exactInput, hasGaps } from './passes';

const LONGEST_CHECK_MS = 15 * 60_000;
const MAX_RECENT = 1000;
const FEWEST_TO_OFFER = 5;
const RAN = ['done', 'running', 'unknown'] as const;

type Action = Doc<'actions'>;
type Sent = { personId: Id<'people'>; action: Action; input: string };

function plainValue(value: unknown) {
  const text = typeof value === 'object' ? exactInput(JSON.stringify({ value })) : String(value);
  return fold(text).replace(/[^\p{L}\p{N}]/gu, '');
}

function countedIn(inputSchema: string, field: string, input: ActionInput): Pick<Use, 'amount' | 'about'> {
  const known = new Set(fieldsOf(inputSchema).map(({ name }) => name));
  const whom = whomFieldsOf(inputSchema, field);
  return {
    amount: Object.keys(input).every((name) => known.has(name)) ? amountOf(input[field]) : null,
    about: whom.every(({ name }) => Object.hasOwn(input, name))
      ? whom.map(({ name, label }) => ({ field: label.toLowerCase(), value: plainValue(input[name]) }))
      : null,
  };
}

const readSent = (inputSchema: string, field: string, input: string) =>
  countedIn(inputSchema, field, maskedInput(readInput(input)));

export function countedFor({ limit, inputSchema }: Action, input: string) {
  return limit && { field: limit.field, ...readSent(inputSchema, limit.field, input) };
}

export function sameKey({ limit, inputSchema }: Action, input: string) {
  const counted = limit && countedIn(inputSchema, limit.field, readInput(input));
  return counted?.amount && counted.about?.length ? JSON.stringify(counted) : exactInput(input);
}

async function latestUses(ctx: QueryCtx, action: Action, field: string, since: number, count: number) {
  const found = await Promise.all(
    RAN.map((status) =>
      ctx.db
        .query('calls')
        .withIndex('by_action', (q) =>
          q.eq('actionId', action._id).eq('door', 'agent').eq('status', status).gt('_creationTime', since),
        )
        .order('desc')
        .take(count),
    ),
  );
  const uses = found
    .flat()
    .map(({ _creationTime, confirmedAt: at = _creationTime, personId: person, inputs = '{}', byLimit, counted }) => {
      const read = counted?.field === field ? counted : countedIn(action.inputSchema, field, readInput(inputs));
      return { at, person, state: byLimit ? ('ahead' as const) : ('yes' as const), ...read };
    })
    .sort((a, b) => a.at - b.at);
  return { uses, isAll: found.every(({ length }) => length < count) };
}

async function dayBefore(ctx: QueryCtx, action: Action, field: string, at: number) {
  const since = at - LIMIT_WINDOW_MS - LONGEST_CHECK_MS;
  const { uses, isAll } = await latestUses(ctx, action, field, since, MAX_RECENT);
  return isAll ? uses : null;
}

export async function pastUses(ctx: QueryCtx, action: Action, field: string) {
  const { uses } = await latestUses(ctx, action, field, 0, USES_JUDGED);
  const first = uses.at(-USES_JUDGED) ?? uses[0];
  return first ? await dayBefore(ctx, action, field, first.at) : [];
}

async function waitingUses(ctx: QueryCtx, { action, personId, input }: Sent, field: string, askedAt: number) {
  const checks = await ctx.db
    .query('checks')
    .withIndex('by_action', (q) => q.eq('actionId', action._id).eq('status', 'waiting').lt('_creationTime', askedAt))
    .take(MAX_RECENT);
  const passes = await ctx.db
    .query('passes')
    .withIndex('by_action', (q) => q.eq('actionId', action._id).eq('usedAt', undefined))
    .take(MAX_RECENT);
  const requests = await waitingOn(ctx, action.toolId);
  if (checks.length === MAX_RECENT || passes.length === MAX_RECENT || requests.length === MAX_REQUESTS) return null;
  const asked = requests.flatMap(({ _creationTime, personId: by, attempt }) =>
    attempt?.actionId === action._id ? [{ _creationTime, personId: by, input: attempt.input }] : [],
  );
  const key = sameKey(action, input);
  const complete = passes.filter((pass) => !hasGaps(action, pass));
  return [...checks, ...complete, ...asked]
    .filter((each) => each.personId !== personId || sameKey(action, each.input ?? '{}') !== key)
    .map(({ _creationTime: at, personId: person, input: sent = '{}' }): Use<Id<'people'>> => {
      return { at, person, state: 'waiting', ...readSent(action.inputSchema, field, sent) };
    })
    .filter(({ about }) => about !== null);
}

async function besides(ctx: QueryCtx, sent: Sent, { field }: Limit, askedAt: number) {
  const now = Date.now();
  const uses = await dayBefore(ctx, sent.action, field, now);
  const waiting = await waitingUses(ctx, sent, field, askedAt);
  const read = readSent(sent.action.inputSchema, field, sent.input);
  const use = { at: now, person: sent.personId, state: 'ahead' as const, ...read };
  return { use, others: uses && waiting && [...uses, ...waiting] };
}

export async function lastDayOf(ctx: QueryCtx, action: Action) {
  const { limit, inputSchema } = action;
  if (!limit) return null;
  const now = Date.now();
  const recent = await dayBefore(ctx, action, limit.field, now);
  const uses = (recent ?? []).filter(({ at, state }) => at > now - LIMIT_WINDOW_MS && state === 'ahead');
  return uses.length === 0 ? null : { count: uses.length, sum: sumWords(uses, unitOf(inputSchema, limit)) };
}

export async function beyondLimit(ctx: QueryCtx, { askedAt = Date.now(), ...sent }: Sent & { askedAt?: number }) {
  const { check, limit, inputSchema } = sent.action;
  if (check !== 'limit') return null;
  if (!limit) return 'What this action takes has changed, so its limit ended until the owner sets a new one.';
  const { use, others } = await besides(ctx, sent, limit, askedAt);
  if (!others) return 'There were too many of these in 24 hours to add them up.';
  const over = overLimit(limit, use, others);
  if (!over) return null;
  const words = overWords(over, limit, unitOf(inputSchema, limit));
  return over.type === 'unreadable' ? `${words} It has to be a plain number like 14.20.` : words;
}

export async function alreadyForSame(ctx: QueryCtx, sent: Sent) {
  const { limit, inputSchema } = sent.action;
  if (!limit) return null;
  const { use, others } = await besides(ctx, sent, limit, Date.now());
  const { uses, field } = forSame(use, others ?? []);
  const sum = sumWords(uses, unitOf(inputSchema, limit)) ?? 'an amount that can’t be read for sure';
  return field && `For the same ${field}, ${sum} already went out in the last 24 hours or wait for a yes.`;
}

export async function limitOffer(ctx: QueryCtx, { action, input }: Sent) {
  const { check, level, inputSchema } = action;
  const [field] = limitFieldsOf(inputSchema);
  if (!field || level !== 'change' || (check !== 'ask' && check !== 'always')) return null;
  const uses = await pastUses(ctx, action, field.name);
  if (!uses) return null;
  const limit = startLimit(field.name);
  const past = judgePast(limit, uses);
  const ahead = past.filter(({ over }) => over === null).length;
  const { amount } = readSent(inputSchema, field.name, input);
  if (!amount || amount > limit.amount || past.length < FEWEST_TO_OFFER || ahead * 2 < past.length) return null;
  return { action: action.name, upTo: amountWords(limit.amount, unitOf(inputSchema, limit)), ahead, of: past.length };
}
