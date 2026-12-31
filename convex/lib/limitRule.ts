import type { Infer } from 'convex/values';
import type { actionLimit } from '../schema';
import { fieldsOf } from './input';

export type Limit = Infer<typeof actionLimit>;

export type Use<Person = string> = {
  at: number;
  person: Person;
  amount: number | null;
  about: { field: string; value: string }[] | null;
  state: 'ahead' | 'yes' | 'waiting';
};

type Over = { type: 'unreadable' | 'amount' | 'count' | 'total' | 'together' | 'unclear'; field?: string | null };

export const LIMIT_WINDOW_MS = 24 * 60 * 60_000;
export const USES_JUDGED = 50;
export const perDayChoices = [1, 2, 3, 5, 10, 20, 50];
const PLAIN_AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;
const SOUNDS_LIKE_AMOUNT = /\b(amount|sum|total|price|quantity|count|betrag|summe|menge|preis)\b/i;
const IS_ID = /\bid$/i;
const CURRENCY = /^\S*(currency|ccy|w(ä|ae)hrung)|currency code|iso.?4217/i;
const SAYS_NOTHING_ABOUT_WHOM = /reason|note|comment|message|description/i;
const UNIT = /\b(euros?|cents?|dollars?|pounds?)\b/i;
const SMALLEST_UNIT = /\b(smallest|minor)\b.*\bunit/i;

export function amountOf(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return PLAIN_AMOUNT.test(String(value)) && Number(value) > 0 ? Number(value) : null;
}

export const hasCurrency = (schema: string) =>
  fieldsOf(schema).some(({ name, hint }) => CURRENCY.test(`${name} ${hint}`));

export function limitFieldsOf(schema: string) {
  if (hasCurrency(schema)) return [];
  const soundsRight = ({ label }: { label: string }) => SOUNDS_LIKE_AMOUNT.test(label);
  return fieldsOf(schema)
    .filter((field) => (field.isNumber && !IS_ID.test(field.label)) || soundsRight(field))
    .sort((a, b) => Number(soundsRight(b)) - Number(soundsRight(a)))
    .map(({ name, label, hint }) => ({
      name,
      label,
      unit: SMALLEST_UNIT.test(hint) ? 'in the smallest unit' : (UNIT.exec(hint)?.[1].toLowerCase() ?? null),
      whom: whomFieldsOf(schema, name).map((each) => each.label.toLowerCase()),
    }));
}

export const unitOf = (schema: string, { field }: Limit) =>
  limitFieldsOf(schema).find(({ name }) => name === field)?.unit ?? null;

export function whomFieldsOf(schema: string, limitField: string) {
  return fieldsOf(schema).filter(
    ({ name, label, isNumber, isRequired }) =>
      isRequired && name !== limitField && !SAYS_NOTHING_ABOUT_WHOM.test(name) && (!isNumber || IS_ID.test(label)),
  );
}

export const startLimit = (field: string): Limit => ({ field, amount: 50, perDay: 5, total: 250 });

const cents = (amount: number) => Math.round(amount * 100);

const sumOf = (uses: Use<unknown>[]) => uses.reduce((sum, { amount }) => sum + cents(amount ?? 0), 0) / 100;

const isUnclear = ({ amount }: Use<unknown>) => amount === null;

function sharedField(use: Use<unknown>, other: Use<unknown>) {
  return use.about?.find(({ field, value }) =>
    other.about?.some((each) => each.field === field && each.value === value),
  )?.field;
}

const lastDay = <Person>(use: Use<Person>, others: Use<Person>[]) =>
  others.filter(({ at, state }) => state === 'waiting' || (at <= use.at && at > use.at - LIMIT_WINDOW_MS));

export function forSame<Person>(use: Use<Person>, others: Use<Person>[]) {
  const recent = lastDay(use, others);
  const uses = use.about?.length
    ? recent.filter((other) => other.about === null || sharedField(use, other))
    : recent.filter(({ person }) => person === use.person);
  return { uses, field: uses.map((other) => sharedField(use, other)).find((name) => name !== undefined) ?? null };
}

export function overLimit<Person>(limit: Limit, use: Use<Person>, others: Use<Person>[]): Over | null {
  if (use.amount === null) return { type: 'unreadable' };
  if (use.amount > limit.amount) return { type: 'amount' };
  const recent = lastDay(use, others);
  const own = recent.filter(({ person, state }) => person === use.person && state !== 'waiting');
  if (own.length >= limit.perDay) return { type: 'count' };
  const { uses: same, field } = forSame(use, others);
  if (same.some(isUnclear)) return { type: 'unclear', field };
  if (sumOf([...same, use]) > limit.amount) return { type: 'together', field };
  const ahead = recent.filter(({ state }) => state === 'ahead');
  if (ahead.some(isUnclear)) return { type: 'unclear' };
  return sumOf([...ahead, use]) > limit.total ? { type: 'total' } : null;
}

export function judgePast<Person>(limit: Limit, uses: Use<Person>[]) {
  const judged: { use: Use<Person>; over: Over | null }[] = [];
  for (const use of uses) {
    const before = judged.map((each) => each.use);
    const over = overLimit(limit, use, before);
    judged.push({ use: { ...use, state: over ? 'yes' : 'ahead' }, over });
  }
  return judged.slice(-USES_JUDGED);
}

export function amountWords(amount: number, unit: string | null) {
  const number = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return unit ? `${number} ${unit}` : number;
}

export const sumWords = (uses: Use<unknown>[], unit: string | null) =>
  uses.some(isUnclear) ? null : amountWords(sumOf(uses), unit);

export function wordsOfLimit({ limit, inputSchema }: { limit?: Limit; inputSchema: string }) {
  if (!limit) return null;
  const words = (amount: number) => amountWords(amount, unitOf(inputSchema, limit));
  return `up to ${words(limit.amount)} each, and in 24 hours ${limit.perDay} for each person and ${words(limit.total)} for everyone together`;
}

export function overWords({ type, field }: Over, limit: Limit, unit: string | null) {
  const above = `above the limit of ${amountWords(limit.amount, unit)}`;
  return {
    unreadable: 'The amount can’t be read for sure.',
    amount: `This is ${above}.`,
    count: `Only ${limit.perDay} in 24 hours can go ahead for each person.`,
    total: `Only ${amountWords(limit.total, unit)} in 24 hours can go ahead for everyone together.`,
    together: `Together with what went out in 24 hours or waits for the same ${field ?? 'person'}, this is ${above}.`,
    unclear: `Something${field ? ` for the same ${field}` : ''} went out in the last 24 hours or still waits, and its amount can’t be read for sure.`,
  }[type];
}
