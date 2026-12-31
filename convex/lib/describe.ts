import type { Infer } from 'convex/values';
import type { pilotDecision } from '../schema';
import type { Level } from './access';

export const levelWords = {
  look: 'look things up',
  change: 'look up and change things',
} satisfies Record<Level, string>;

export type Decision = Infer<typeof pilotDecision>;

export const decisionWords = {
  goOn: 'go on',
  change: 'change something',
  stop: 'stop',
} satisfies Record<Decision, string>;

export function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

const spans = [
  { minutes: 24 * 60, one: 'day', many: 'days' },
  { minutes: 60, one: 'hour', many: 'hours' },
  { minutes: 1, one: 'minute', many: 'minutes' },
];

export function agoWords(time: number) {
  const minutes = Math.floor((Date.now() - time) / 60_000);
  const span = spans.find((each) => minutes >= each.minutes);
  return span ? `${plural(Math.floor(minutes / span.minutes), span.one, span.many)} ago` : 'just now';
}

export const peopleWords = (count: number) => plural(count, 'person', 'people');

export function humanise(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function short(text: string, max: number) {
  const letters = [...oneLine(text)];
  return letters.length > max ? `${letters.slice(0, max - 1).join('')}…` : letters.join('');
}
