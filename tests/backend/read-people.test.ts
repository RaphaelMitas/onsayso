import { expect, test } from 'vitest';
import { readPeople } from '@/components/access/readPeople';

const ada = { name: 'Ada Moreau', email: 'ada@partner.example', isGuessed: false };

test.each([
  ['from a mail program', 'Ada Moreau <Ada@partner.example>'],
  ['with quotes', '"Moreau, Ada" <ada@partner.example>'],
  ['with a comma', 'Ada Moreau, ada@partner.example'],
  ['the other way round', 'ada@partner.example, Ada Moreau'],
  ['from a spreadsheet', 'Ada Moreau\tada@partner.example'],
  ['from a spreadsheet with two name columns', 'Ada\tMoreau\tada@partner.example\tSupport'],
  ['with only a space', 'Ada Moreau ada@partner.example'],
  ['with semicolons and a number', '17;Ada;Moreau;ada@partner.example'],
])('one person %s', (_, line) => {
  expect(readPeople(line)).toEqual({ people: [ada], unclear: [] });
});

test('a list with a heading, blanks, doubles and a line without an email', () => {
  const text = 'Name\tEmail\n\nAda Moreau\tada@partner.example\nada@partner.example\nBen Ito\n';
  expect(readPeople(text)).toEqual({ people: [ada], unclear: ['Ben Ito'] });
});

test('several people on one line', () => {
  const { people } = readPeople(
    'Ada Moreau <ada@partner.example>, Ben Ito <ben@partner.example>; c.day@partner.example',
  );
  expect(people.map(({ name, isGuessed }) => [name, isGuessed])).toEqual([
    ['Ada Moreau', false],
    ['Ben Ito', false],
    ['C Day', true],
  ]);
});
