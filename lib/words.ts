import type { Doc } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { levelWords, plural } from '@/convex/lib/describe';

export const levelLabel = {
  look: 'Look up only',
  change: 'Look up and change',
} satisfies Record<Level, string>;

const roles = ['You', 'The owner', 'An admin', 'Your AI app'];

export const isRole = (name: string) => roles.includes(name);

export const firstName = (name: string) => (isRole(name) ? name : name.split(' ')[0]);

export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const list = new Intl.ListFormat('en-GB');

export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const asSentence = (text: string) => (/[^.!?…]$/.test(text) ? `${text}.` : text);

type About = { kind: Doc<'tools'>['kind']; description: string };

export function aboutTool({ kind, description }: About, owner: string | null) {
  if (kind !== 'table') return asSentence(description);
  return description ? `${firstName(owner ?? 'The owner')} says it is for: “${asSentence(description)}”` : 'A table.';
}

export const joinWords = (words: string[]) => list.format(words);

const choice = new Intl.ListFormat('en-GB', { type: 'disjunction' });

export const orWords = (words: string[]) => choice.format(words);

export const agentName = (name: string, verified: boolean) => (verified ? name : `${name} (name not verified)`);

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
export const fullDate = format({ day: 'numeric', month: 'long', year: 'numeric' });
export const clock = format({ hour: '2-digit', minute: '2-digit' });
const fullDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
const dayFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
export const dayRange = (from: number, to: number) => dayFormatter.formatRange(from, to);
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

const units = [
  { ms: DAY, one: 'day', many: 'days' },
  { ms: 60 * 60_000, one: 'hour', many: 'hours' },
  { ms: 60_000, one: 'minute', many: 'minutes' },
  { ms: 1000, one: 'second', many: 'seconds' },
];

export function durationWords(ms: number) {
  const rounded = Math.max(1000, ms);
  const from = units.findIndex((unit) => rounded >= unit.ms);
  return units
    .slice(from, from + 2)
    .map(({ ms: size, one, many }, index, [first]) => {
      const count = Math.floor((index === 0 ? rounded : rounded % first.ms) / size);
      return count > 0 ? plural(count, one, many) : null;
    })
    .filter((words) => words !== null)
    .join(' ');
}

const JUST_NOW = 2 * 60_000;

export function sinceWords(time: number, now: number) {
  return now - time < JUST_NOW ? 'just now' : momentWords(time, now);
}

export function whenWords(time: number, now: number) {
  return dayWords(time, now) === 'Today' ? `today at ${clock(time)}` : `on ${dayMonth(time)}`;
}

export const monthWords = (month: string) => monthYear(Date.parse(`${month}-01`));
