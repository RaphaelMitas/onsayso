import type { Infer } from 'convex/values';
import type { actionLimit } from '../schema';
import { fieldsOf } from './input';

export type Limit = Infer<typeof actionLimit>;

export type Use<Person = string> = {
  at: number;
  person: Person;
  amount: number | null;
  about: { field: string; value: string }[] | null;
};

type Over =
  | { type: 'unreadable' }
  | { type: 'amount'; amount: number }
  | { type: 'count'; number: number }
  | { type: 'together'; field: string; earlier: number; sum: number }
  | { type: 'unclear'; field: string | null };

export const LIMIT_WINDOW_MS = 24 * 60 * 60_000;
const PLAIN_AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;
const SOUNDS_LIKE_AMOUNT = /\b(amount|sum|total|price|quantity|count|betrag|summe|menge|preis)\b/i;
const SAYS_NOTHING_ABOUT_WHOM = /currency|reason|note|comment|message|description/i;
const UNIT = /\b(euros?|cents?|dollars?|pounds?)\b/i;

export function amountOf(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return PLAIN_AMOUNT.test(String(value)) && Number(value) > 0 ? Number(value) : null;
}

export function limitFieldsOf(schema: string) {
  return fieldsOf(schema)
    .filter(({ label, isNumber }) => isNumber || SOUNDS_LIKE_AMOUNT.test(label))
    .map(({ name, label, hint }) => ({
      name,
      label,
      unit: UNIT.exec(hint)?.[1].toLowerCase() ?? null,
      whom: whomFieldsOf(schema, name).map((each) => each.label.toLowerCase()),
    }));
}

export function unitOf(schema: string, { field }: Limit) {
  return limitFieldsOf(schema).find(({ name }) => name === field)?.unit ?? null;
}

export function whomFieldsOf(schema: string, limitField: string) {
  return fieldsOf(schema).filter(
    ({ name, isNumber, isRequired }) =>
      isRequired && name !== limitField && !SAYS_NOTHING_ABOUT_WHOM.test(name) && (!isNumber || /id$/i.test(name)),
  );
}

const cents = (amount: number) => Math.round(amount * 100);

function sharedField(use: Use<unknown>, other: Use<unknown>) {
  return use.about?.find(({ field, value }) =>
    other.about?.some((each) => each.field === field && each.value === value),
  )?.field;
}

export function overLimit<Person>(limit: Limit, use: Use<Person>, others: Use<Person>[]): Over | null {
  if (use.amount === null) return { type: 'unreadable' };
  if (use.amount > limit.amount) return { type: 'amount', amount: use.amount };
  const recent = others.filter(({ at }) => at <= use.at && at > use.at - LIMIT_WINDOW_MS);
  const own = recent.filter(({ person }) => person === use.person);
  if (own.length >= limit.perDay) return { type: 'count', number: own.length + 1 };
  const isAboutNobody = use.about === null || use.about.length === 0;
  const same = isAboutNobody ? own : recent.filter((other) => other.about === null || sharedField(use, other));
  const field = same.map((other) => sharedField(use, other)).find((name) => name !== undefined) ?? null;
  if (same.some(({ amount }) => amount === null)) return { type: 'unclear', field };
  const earlier = same.reduce((sum, { amount }) => sum + cents(amount ?? 0), 0);
  const sum = earlier + cents(use.amount);
  if (sum <= cents(limit.amount)) return null;
  return { type: 'together', field: field ?? 'person', earlier: earlier / 100, sum: sum / 100 };
}

export function amountWords(amount: number, unit: string | null) {
  const number = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return unit ? `${number} ${unit}` : number;
}

function limitWords({ amount, perDay }: Limit, unit: string | null) {
  return `up to ${amountWords(amount, unit)} each and ${perDay} in 24 hours for each person`;
}

export function wordsOfLimit({ limit, inputSchema }: { limit?: Limit; inputSchema: string }) {
  return limit ? limitWords(limit, unitOf(inputSchema, limit)) : null;
}

export function overWords(over: Over, limit: Limit, unit: string | null) {
  const most = amountWords(limit.amount, unit);
  switch (over.type) {
    case 'unreadable':
      return 'The amount can’t be read for sure.';
    case 'amount':
      return `${amountWords(over.amount, unit)} is above the limit of ${most}.`;
    case 'count':
      return `This is number ${over.number} in 24 hours. The limit is ${limit.perDay} for each person.`;
    case 'together':
      return `For the same ${over.field}, ${amountWords(over.earlier, unit)} went out in the last 24 hours. Together that is ${amountWords(over.sum, unit)}, and the limit is ${most}.`;
    case 'unclear':
      return `Something went out in the last 24 hours${over.field ? ` for the same ${over.field}` : ''}, and its amount can’t be read for sure.`;
  }
}
