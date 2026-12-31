import { oneLine } from './describe';

export const visibleLine = (text: string) =>
  oneLine(oneLine(text).replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, ''));

export function fold(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

export function wordsIn(text: string) {
  return fold(text)
    .split(/[^\p{L}\p{N}@._-]+/u)
    .filter(Boolean);
}

export function matches(text: string, ...fields: (string | null | undefined)[]) {
  const content = fold(fields.filter(Boolean).join(' '));
  return wordsIn(text).every((word) => content.includes(word));
}

export const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, '') : word);

function wordScore(word: string, titleWords: string[], detail: string): number {
  if (titleWords.some((candidate) => singular(candidate) === word)) return 4;
  if (titleWords.some((candidate) => candidate.startsWith(word))) return 3;
  if (titleWords.some((candidate) => candidate.includes(word))) return 2;
  return detail.includes(word) ? 1 : 0;
}

export function bestMatches<T>(items: T[], text: string, read: (item: T) => { title: string; detail: string }) {
  const wanted = wordsIn(text).map(singular);
  return items
    .flatMap((item) => {
      const { title, detail } = read(item);
      const titleWords = wordsIn(title);
      const scores = wanted.map((word) => wordScore(word, titleWords, fold(detail)));
      if (scores.includes(0)) return [];
      return [{ item, score: scores.reduce((sum, score) => sum + score, 0), length: titleWords.length }];
    })
    .sort((a, b) => b.score - a.score || a.length - b.length)
    .map(({ item }) => item);
}
