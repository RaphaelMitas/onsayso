import type { Infer } from 'convex/values';
import type { actionLimit } from '../schema';
import { fieldsOf, readSchema } from './input';

export type Limit = Infer<typeof actionLimit>;

export type Use<Person = string> = {
  at: number;
  person: Person;
  amount: number | null;
  currency: string | null;
  about: { field: string; value: string }[] | null;
  state: 'ahead' | 'yes' | 'waiting';
};

type Over =
  | { type: 'unreadable' }
  | { type: 'currency' }
  | { type: 'amount'; amount: number }
  | { type: 'count'; number: number }
  | { type: 'total'; earlier: number }
  | { type: 'together'; field: string; earlier: number; sum: number; isWaiting: boolean }
  | { type: 'unclear'; field: string | null };

export const LIMIT_WINDOW_MS = 24 * 60 * 60_000;
export const USES_READ = 100;
const USES_JUDGED = 50;
const START = { amount: 50, perDay: 5, total: 250 };
const PLAIN_AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;
const SOUNDS_LIKE_AMOUNT = /\b(amount|sum|total|price|quantity|count|betrag|summe|menge|preis)\b/i;
const CURRENCY_NAME = /currency|w(ä|ae)hrung/i;
const CURRENCY_HINT = /currency code|iso.?4217/i;
const SAYS_NOTHING_ABOUT_WHOM = /reason|note|comment|message|description/i;
const UNIT = /\b(euros?|cents?|dollars?|pounds?)\b/i;
const SMALLEST_UNIT = /\b(smallest|minor)\b.*\bunit/i;
const COMMON_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF'];

export function amountOf(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return PLAIN_AMOUNT.test(String(value)) && Number(value) > 0 ? Number(value) : null;
}

export const currencyCode = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : '');

export function currencyFieldOf(schema: string) {
  return fieldsOf(schema).find(({ name, hint }) => CURRENCY_NAME.test(name) || CURRENCY_HINT.test(hint)) ?? null;
}

function currenciesOf(schema: string) {
  const field = currencyFieldOf(schema);
  if (!field) return null;
  const allowed = readSchema(schema).properties?.[field.name].enum;
  return Array.isArray(allowed) ? allowed.map(currencyCode).filter(Boolean) : COMMON_CURRENCIES;
}

export function limitFieldsOf(schema: string) {
  const currencies = currenciesOf(schema);
  return fieldsOf(schema)
    .filter(({ label, isNumber }) => isNumber || SOUNDS_LIKE_AMOUNT.test(label))
    .map(({ name, label, hint }) => ({
      name,
      label,
      unit: SMALLEST_UNIT.test(hint) ? 'in the smallest unit' : (UNIT.exec(hint)?.[1].toLowerCase() ?? null),
      currencies,
      whom: whomFieldsOf(schema, name).map((each) => each.label.toLowerCase()),
    }));
}

type LimitField = ReturnType<typeof limitFieldsOf>[number];

export function unitWords({ unit }: Pick<LimitField, 'unit'>, currency: string | undefined) {
  if (!currency || !unit) return currency ?? unit;
  if (unit.startsWith('in ')) return `${unit} of ${currency}`;
  return unit.startsWith('cent') ? `${currency} cents` : currency;
}

export function unitOf(schema: string, { field, currency }: Limit) {
  return unitWords(limitFieldsOf(schema).find(({ name }) => name === field) ?? { unit: null }, currency);
}

export function whomFieldsOf(schema: string, limitField: string) {
  const currency = currencyFieldOf(schema)?.name;
  return fieldsOf(schema).filter(
    ({ name, isNumber, isRequired }) =>
      isRequired &&
      name !== limitField &&
      name !== currency &&
      !SAYS_NOTHING_ABOUT_WHOM.test(name) &&
      (!isNumber || /id$/i.test(name)),
  );
}

export function startLimit({ name, currencies }: LimitField, uses: Use<unknown>[]): Limit {
  const used = uses.findLast(({ currency }) => currency)?.currency;
  return { field: name, ...START, currency: used ?? currencies?.[0] };
}

const cents = (amount: number) => Math.round(amount * 100);

const isForeign = ({ currency }: Limit, use: Use<unknown>) => use.currency !== null && use.currency !== currency;

export function sumOf(limit: Limit, uses: Use<unknown>[]) {
  return uses.reduce((sum, use) => sum + (isForeign(limit, use) ? 0 : cents(use.amount ?? 0)), 0) / 100;
}

function sharedField(use: Use<unknown>, other: Use<unknown>) {
  return use.about?.find(({ field, value }) =>
    other.about?.some((each) => each.field === field && each.value === value),
  )?.field;
}

export function overLimit<Person>(limit: Limit, use: Use<Person>, others: Use<Person>[]): Over | null {
  if (isForeign(limit, use)) return { type: 'currency' };
  if (use.amount === null) return { type: 'unreadable' };
  if (use.amount > limit.amount) return { type: 'amount', amount: use.amount };
  const isUnclear = (other: Use<Person>) => other.amount === null || isForeign(limit, other);
  const recent = others.filter(
    ({ at, state }) => state === 'waiting' || (at <= use.at && at > use.at - LIMIT_WINDOW_MS),
  );
  const own = recent.filter(({ person }) => person === use.person);
  const count = own.filter(({ state }) => state !== 'waiting').length;
  if (count >= limit.perDay) return { type: 'count', number: count + 1 };
  const isAboutNobody = use.about === null || use.about.length === 0;
  const same = isAboutNobody ? own : recent.filter((other) => other.about === null || sharedField(use, other));
  const field = same.map((other) => sharedField(use, other)).find((name) => name !== undefined) ?? null;
  if (same.some(isUnclear)) return { type: 'unclear', field };
  const earlier = sumOf(limit, same);
  const sum = sumOf(limit, [...same, use]);
  if (sum > limit.amount) {
    const isWaiting = same.some(({ state }) => state === 'waiting');
    return { type: 'together', field: field ?? 'person', earlier, sum, isWaiting };
  }
  const ahead = recent.filter(({ state }) => state === 'ahead');
  if (ahead.some(isUnclear)) return { type: 'unclear', field: null };
  return sumOf(limit, [...ahead, use]) > limit.total ? { type: 'total', earlier: sumOf(limit, ahead) } : null;
}

export function judgePast<Person>(limit: Limit, uses: Use<Person>[]) {
  const judged: { use: Use<Person>; over: Over | null }[] = [];
  for (const use of uses) {
    const over = overLimit(
      limit,
      use,
      judged.map((each) => each.use),
    );
    judged.push({ use: { ...use, state: over ? 'yes' : 'ahead' }, over });
  }
  return judged.slice(-USES_JUDGED);
}

export function amountWords(amount: number, unit: string | null) {
  const number = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return unit ? `${number} ${unit}` : number;
}

export function wordsOfLimit({ limit, inputSchema }: { limit?: Limit; inputSchema: string }) {
  if (!limit) return null;
  const words = (amount: number) => amountWords(amount, unitOf(inputSchema, limit));
  return `up to ${words(limit.amount)} each, and in 24 hours ${limit.perDay} for each person and ${words(limit.total)} for everyone together`;
}

export function overWords(over: Over, limit: Limit, unit: string | null) {
  const words = (amount: number) => amountWords(amount, unit);
  switch (over.type) {
    case 'unreadable':
      return 'The amount can’t be read for sure.';
    case 'currency':
      return limit.currency ? `Only ${limit.currency} can go ahead.` : 'The limit does not say which currency counts.';
    case 'amount':
      return `${words(over.amount)} is above the limit of ${words(limit.amount)}.`;
    case 'count':
      return `This is number ${over.number} in 24 hours. The limit is ${limit.perDay} for each person.`;
    case 'total':
      return `In the last 24 hours, ${words(over.earlier)} went ahead for everyone together. The limit for that is ${words(limit.total)}.`;
    case 'together':
      return `For the same ${over.field}, ${words(over.earlier)} ${over.isWaiting ? 'already went out or wait for a yes' : 'went out in the last 24 hours'}. Together that is ${words(over.sum)}, and the limit is ${words(limit.amount)}.`;
    case 'unclear':
      return `Something${over.field ? ` for the same ${over.field}` : ''} went out in the last 24 hours or still waits, and its amount can’t be read for sure.`;
  }
}
