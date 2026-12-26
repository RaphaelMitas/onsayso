import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { refuse } from './refuse';
import { MIN_PEOPLE_FOR_DETAILS } from './usage';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_TOOLS = 1000;

export function monthBefore(month: string, by: number) {
  if (!MONTH.test(month)) refuse('Choose a month.');
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 - by)).toISOString().slice(0, 7);
}

export async function usageIn(ctx: QueryCtx, month: string) {
  return await ctx.db
    .query('usage')
    .withIndex('by_month', (q) => q.eq('month', month))
    .take(MAX_TOOLS);
}

export const showsNumbers = (row: Doc<'usage'>) => row.people >= MIN_PEOPLE_FOR_DETAILS;
