import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { asSentence, monthWords } from '@/lib/words';

type Report = NonNullable<FunctionReturnType<typeof api.report.quarter>>;
type Reached = Omit<NonNullable<Report['people']>, 'month'>;

const number = new Intl.NumberFormat('en-GB');

export const numberWords = (value: number) => number.format(value);

export const reachedWords = ({ count, total, isAtLeast }: Reached) =>
  isAtLeast
    ? `At least ${number.format(count)} of ${number.format(total)}`
    : `${number.format(count)} of ${number.format(total)}`;

export const shareWords = ({ count, total, isAtLeast }: Reached) =>
  `${isAtLeast ? 'at least ' : ''}${Math.floor((count / total) * 100)}%`;

const waits: Record<string, string> = {
  15: 'Within 15 minutes',
  60: 'Within 1 hour',
  240: 'Within 4 hours',
  1440: 'Within a day',
  2880: 'Within 2 days',
  10080: 'Within a week',
};

export const waitWords = ({ minutes }: NonNullable<Report['answered']>) =>
  waits[String(minutes)] ?? 'After more than a week';

export const monthName = (month: string) => monthWords(month).split(' ')[0];

export const beforeWords = (before: string, company: string) =>
  `Before: ${asSentence(before)} ${company} says so, it was not counted.`;
