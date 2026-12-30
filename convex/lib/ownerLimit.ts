import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { ActionInput } from './input';
import { readInput, readSchema } from './input';
import type { Use } from './limitRule';
import { amountOf, amountWords, LIMIT_WINDOW_MS, overLimit, overWords, unitOf, whomFieldsOf } from './limitRule';
import { keptText } from './mask';
import { fold } from './matching';

const LONGEST_CHECK_MS = 15 * 60_000;
const MAX_RECENT = 1000;
const WENT_AHEAD = ['done', 'running', 'unknown'] as const;

const plainValue = (value: unknown) => fold(String(value)).replace(/[^\p{L}\p{N}]/gu, '');

function readUse(inputSchema: string, field: string, input: ActionInput): Pick<Use, 'amount' | 'about'> {
  const known = readSchema(inputSchema).properties ?? {};
  const isKnown = Object.keys(input).every((name) => Object.hasOwn(known, name));
  const whom = whomFieldsOf(inputSchema, field);
  return {
    amount: isKnown ? amountOf(input[field]) : null,
    about: whom.every(({ name }) => Object.hasOwn(input, name))
      ? whom.map(({ name, label }) => ({ field: label.toLowerCase(), value: plainValue(input[name]) }))
      : null,
  };
}

export async function latestUses(
  ctx: QueryCtx,
  { action, field, since, count }: { action: Doc<'actions'>; field: string; since: number; count: number },
) {
  const found = await Promise.all(
    WENT_AHEAD.map((status) =>
      ctx.db
        .query('calls')
        .withIndex('by_action', (q) => q.eq('actionId', action._id).eq('status', status).gt('_creationTime', since))
        .order('desc')
        .take(count),
    ),
  );
  return found
    .flat()
    .filter(({ door }) => door === 'agent')
    .map(({ _creationTime, confirmedAt, personId, inputs }): Use<Id<'people'>> => ({
      at: confirmedAt ?? _creationTime,
      person: personId,
      ...(inputs === undefined ? { amount: null, about: null } : readUse(action.inputSchema, field, readInput(inputs))),
    }))
    .sort((a, b) => a.at - b.at)
    .slice(-count);
}

export async function lastDayOf(ctx: QueryCtx, action: Doc<'actions'>, personId: Id<'people'>) {
  const { limit, inputSchema } = action;
  if (!limit) return null;
  const now = Date.now();
  const since = now - LIMIT_WINDOW_MS - LONGEST_CHECK_MS;
  const uses = (await latestUses(ctx, { action, field: limit.field, since, count: MAX_RECENT })).filter(
    ({ person, at }) => person === personId && at > now - LIMIT_WINDOW_MS,
  );
  const sum = uses.reduce((total, { amount }) => total + Math.round((amount ?? 0) * 100), 0) / 100;
  return { count: uses.length, sum: amountWords(sum, unitOf(inputSchema, limit)) };
}

export async function beyondLimit(
  ctx: QueryCtx,
  { action, personId, input }: { action: Doc<'actions'>; personId: Id<'people'>; input: string },
) {
  const { limit, inputSchema } = action;
  if (action.check !== 'limit') return null;
  if (!limit) return 'The limit for this is missing.';
  const now = Date.now();
  const since = now - LIMIT_WINDOW_MS - LONGEST_CHECK_MS;
  const recent = await latestUses(ctx, { action, field: limit.field, since, count: MAX_RECENT });
  if (recent.length === MAX_RECENT) return 'There were too many of these in 24 hours to add them up.';
  const sent = readInput(input);
  const { about } = readUse(inputSchema, limit.field, readInput(keptText(sent)));
  const { amount } = readUse(inputSchema, limit.field, sent);
  const over = overLimit(limit, { at: now, person: personId, amount, about }, recent);
  if (!over) return null;
  const words = overWords(over, limit, unitOf(inputSchema, limit));
  return over.type === 'unreadable' ? `${words} It has to be a plain number like 14.20.` : words;
}
