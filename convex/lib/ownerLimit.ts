import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { ActionInput } from './input';
import { readInput, readSchema } from './input';
import type { Limit, Use } from './limitRule';
import {
  amountOf,
  amountWords,
  currencyCode,
  currencyFieldOf,
  judgePast,
  LIMIT_WINDOW_MS,
  limitFieldsOf,
  overLimit,
  overWords,
  startLimit,
  sumOf,
  unitOf,
  USES_READ,
  whomFieldsOf,
} from './limitRule';
import { keptText } from './mask';
import { fold } from './matching';
import { waitingOn } from './openAccess';
import { exactInput, unusedPasses } from './passes';

const LONGEST_CHECK_MS = 15 * 60_000;
const MAX_RECENT = 1000;
const FEWEST_TO_OFFER = 5;
const RAN = ['done', 'running', 'unknown'] as const;

type Read = Pick<Use, 'amount' | 'currency' | 'about'>;

const plainValue = (value: unknown) => fold(String(value)).replace(/[^\p{L}\p{N}]/gu, '');

function readerFor(inputSchema: string, field: string) {
  const known = readSchema(inputSchema).properties ?? {};
  const whom = whomFieldsOf(inputSchema, field);
  const currency = currencyFieldOf(inputSchema);
  return (input: ActionInput): Read => ({
    amount: Object.keys(input).every((name) => Object.hasOwn(known, name)) ? amountOf(input[field]) : null,
    currency: currency && currencyCode(input[currency.name]),
    about: whom.every(({ name }) => Object.hasOwn(input, name))
      ? whom.map(({ name, label }) => ({ field: label.toLowerCase(), value: plainValue(input[name]) }))
      : null,
  });
}

function sentReaderFor(inputSchema: string, field: string) {
  const read = readerFor(inputSchema, field);
  return (input: string): Read => {
    const sent = readInput(input);
    return { ...read(sent), about: read(readInput(keptText(sent))).about };
  };
}

type Reading = { action: Doc<'actions'>; field: string; since: number; count: number };

export async function latestUses(ctx: QueryCtx, { action, field, since, count }: Reading) {
  const read = readerFor(action.inputSchema, field);
  const found = await Promise.all(
    RAN.map((status) =>
      ctx.db
        .query('calls')
        .withIndex('by_action', (q) => q.eq('actionId', action._id).eq('status', status).gt('_creationTime', since))
        .order('desc')
        .take(count),
    ),
  );
  const uses = found
    .flat()
    .filter(({ door }) => door === 'agent')
    .map(({ _creationTime, confirmedAt, personId, inputs = '{}', byLimit }): Use<Id<'people'>> => ({
      at: confirmedAt ?? _creationTime,
      person: personId,
      state: byLimit ? 'ahead' : 'yes',
      ...read(readInput(inputs)),
    }))
    .sort((a, b) => a.at - b.at)
    .slice(-count);
  return { uses, isAll: found.every(({ length }) => length < count) };
}

async function waitingUses(
  ctx: QueryCtx,
  { action, field, askedAt }: { action: Doc<'actions'>; field: string; askedAt: number },
  isItself: (check: Doc<'checks'>) => boolean,
) {
  const read = sentReaderFor(action.inputSchema, field);
  const checks = await ctx.db
    .query('checks')
    .withIndex('by_action', (q) => q.eq('actionId', action._id).eq('status', 'waiting').lt('_creationTime', askedAt))
    .order('desc')
    .take(MAX_RECENT);
  const asked = (await waitingOn(ctx, action.toolId)).flatMap(({ _creationTime, personId, attempt }) =>
    attempt ? [{ _creationTime, personId, ...attempt }] : [],
  );
  return [...checks.filter((check) => !isItself(check)), ...asked, ...(await unusedPasses(ctx))]
    .filter(({ actionId, _creationTime }) => actionId === action._id && _creationTime < askedAt)
    .map(({ _creationTime, personId, input = '{}' }): Use<Id<'people'>> => ({
      at: _creationTime,
      person: personId,
      state: 'waiting',
      ...read(input),
    }))
    .filter(({ about }) => about !== null);
}

function recentUses(ctx: QueryCtx, action: Doc<'actions'>, { field }: Limit) {
  const since = Date.now() - LIMIT_WINDOW_MS - LONGEST_CHECK_MS;
  return latestUses(ctx, { action, field, since, count: MAX_RECENT });
}

export async function lastDayOf(ctx: QueryCtx, action: Doc<'actions'>, isCounted: (use: Use<Id<'people'>>) => boolean) {
  const { limit, inputSchema } = action;
  if (!limit) return null;
  const since = Date.now() - LIMIT_WINDOW_MS;
  const uses = (await recentUses(ctx, action, limit)).uses.filter((use) => use.at > since && isCounted(use));
  return { count: uses.length, sum: amountWords(sumOf(limit, uses), unitOf(inputSchema, limit)) };
}

export async function beyondLimit(
  ctx: QueryCtx,
  args: { action: Doc<'actions'>; personId: Id<'people'>; input: string; askedAt?: number },
) {
  const { action, personId, input } = args;
  const { limit, inputSchema } = action;
  if (action.check !== 'limit') return null;
  if (!limit) return 'The limit for this is missing.';
  const now = Date.now();
  const { uses, isAll } = await recentUses(ctx, action, limit);
  if (!isAll) return 'There were too many of these in 24 hours to add them up.';
  const exact = exactInput(input);
  const waiting = await waitingUses(
    ctx,
    { action, field: limit.field, askedAt: args.askedAt ?? now },
    (check) => check.personId === personId && exactInput(check.input ?? '{}') === exact,
  );
  const use = { at: now, person: personId, state: 'ahead' as const, ...sentReaderFor(inputSchema, limit.field)(input) };
  const over = overLimit(limit, use, [...uses, ...waiting]);
  if (!over) return null;
  const words = overWords(over, limit, unitOf(inputSchema, limit));
  return over.type === 'unreadable' ? `${words} It has to be a plain number like 14.20.` : words;
}

export async function limitOffer(ctx: QueryCtx, action: Doc<'actions'>, input: string) {
  const { check, level, inputSchema } = action;
  const [field] = limitFieldsOf(inputSchema);
  if (!field || !input || level !== 'change' || (check !== 'ask' && check !== 'always')) return null;
  const { uses } = await latestUses(ctx, { action, field: field.name, since: 0, count: USES_READ });
  const limit = startLimit(field, uses);
  const past = judgePast(limit, uses);
  const ahead = past.filter(({ over }) => over === null).length;
  const isLikeThis = sentReaderFor(inputSchema, field.name)(input);
  const wouldGo = overLimit(limit, { at: 0, person: null, state: 'ahead', ...isLikeThis }, []) === null;
  if (!wouldGo || past.length < FEWEST_TO_OFFER || ahead * 2 < past.length) return null;
  return { action: action.name, upTo: amountWords(limit.amount, unitOf(inputSchema, limit)), ahead, of: past.length };
}
