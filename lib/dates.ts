const dayFormat = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });

const momentFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium' });

export type Days = { first: string; last: string };

export const dayOf = (time: number) => dayFormat.format(time);
export const momentOf = (time: number) => momentFormat.format(time);

function midnight(day: string, shift = 0) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date + shift).getTime();
}

export function lastDays(count: number, now: number): Days {
  const last = dayOf(now);
  return { first: dayOf(midnight(last, 1 - count)), last };
}

export const timesOf = ({ first, last }: Days) => ({ from: midnight(first), to: midnight(last, 1) });
