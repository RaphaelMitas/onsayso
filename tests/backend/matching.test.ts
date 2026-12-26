import { expect, test } from 'vitest';
import { bestMatches, matches } from '@/convex/lib/matching';

const actions = [
  { title: 'List pull requests', detail: 'All open pull requests, also merged ones.' },
  { title: 'Merge a branch', detail: 'Merge one branch into another, without a pull request.' },
  { title: 'Merge a pull request', detail: 'Merge it into the base branch.' },
  { title: 'Create an issue', detail: 'Report a problem.' },
];
const find = (text: string) => bestMatches(actions, text, (action) => action).map(({ title }) => title);

test('words are found on their own, and the best title comes first', () => {
  expect(find('merge pull request')).toEqual(['Merge a pull request', 'List pull requests', 'Merge a branch']);
  expect(find('request pull')[0]).toBe('List pull requests');
  expect(find('issues')).toEqual(['Create an issue']);
  expect(find('merge issue')).toEqual([]);
});

test('accents and order do not matter', () => {
  expect(matches('muller jorg', 'Jörg Müller', 'j.mueller@rackline.example')).toBe(true);
  expect(matches('jorg finance', 'Jörg Müller', undefined)).toBe(false);
});
