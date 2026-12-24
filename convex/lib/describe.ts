import type { Level } from './access';

export const levelWords = {
  look: 'look things up',
  change: 'look up and change things',
} satisfies Record<Level, string>;

export function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

export const peopleWords = (count: number) => plural(count, 'person', 'people');
