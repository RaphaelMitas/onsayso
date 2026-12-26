import { expect, test } from 'vitest';
import { csvOf } from '@/lib/downloadCsv';

test('a name can’t break out of its cell or run as a formula', () => {
  expect(csvOf([['Ada "A", Moreau', '=1+1', 'plain']])).toBe('"Ada ""A"", Moreau",\'=1+1,plain');
});
