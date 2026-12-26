import type { Level } from '@/convex/lib/access';
import { levelWords } from '@/convex/lib/describe';

export const levelLabel = {
  look: 'Look up only',
  change: 'Look up and change',
} satisfies Record<Level, string>;

const roles = ['You', 'The owner', 'An admin'];

export const isRole = (name: string) => roles.includes(name);

export const firstName = (name: string) => (isRole(name) ? name : name.split(' ')[0]);

export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const list = new Intl.ListFormat('en-GB');

export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const asSentence = (text: string) => (/[^.!?…]$/.test(text) ? `${text}.` : text);

export const joinWords = (words: string[]) => list.format(words);

const MAX_TITLES = 3;

export function doingWords(titles: string[], level: Level) {
  if (titles.length === 0) return levelWords[level];
  if (titles.length <= MAX_TITLES) return joinWords(titles.map(lowerFirst));
  const shown = titles.slice(0, MAX_TITLES - 1).map(lowerFirst);
  return joinWords([...shown, `do ${titles.length - shown.length} more things`]);
}

type Reason = { type: 'everyone' | 'group' | 'person'; name: string; included: string | null };

export function throughWords({ type, name, included }: Reason) {
  if (type === 'everyone') return 'Open to everyone';
  if (type === 'person') return 'Opened personally';
  return included ? `Through ${name}, which includes ${included}` : `Through ${name}`;
}

export function yourReason(reason: Reason & { openedBy: string | null; openedAt: number }) {
  if (reason.type !== 'person') return throughWords(reason);
  if (reason.openedBy === reason.name) return `You opened this yourself on ${dayMonth(reason.openedAt)}`;
  return `${firstName(reason.openedBy ?? 'Someone')} opened this for you on ${dayMonth(reason.openedAt)}`;
}

export function yourReasons(reasons: Parameters<typeof yourReason>[0][]) {
  return joinWords(
    reasons.map((reason, index) =>
      index > 0 && reason.type !== 'person' ? lowerFirst(yourReason(reason)) : yourReason(reason),
    ),
  );
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-GB', options);
  return (time: number) => formatter.format(time);
};

export const dayMonth = format({ day: 'numeric', month: 'long' });
export const clock = format({ hour: '2-digit', minute: '2-digit' });
const fullDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
const monthYear = format({ month: 'long', year: 'numeric', timeZone: 'UTC' });

export const DAY = 24 * 60 * 60 * 1000;

export function dayWords(time: number, now: number) {
  const day = fullDay(time);
  if (day === fullDay(now)) return 'Today';
  return day === fullDay(now - DAY) ? 'Yesterday' : day;
}

export function momentWords(time: number, now: number) {
  return dayWords(time, now) === 'Today' ? `at ${clock(time)}` : `on ${dayMonth(time)} at ${clock(time)}`;
}

const JUST_NOW = 2 * 60_000;

export function sinceWords(time: number, now: number) {
  return now - time < JUST_NOW ? 'just now' : momentWords(time, now);
}

export const monthWords = (month: string) => monthYear(Date.parse(`${month}-01`));
