const SHORT = 3;
const STEM = 4;
const small = new Set(
  'and are can does for from get give has have how into make need our please that the their this want was what where who with you your'.split(
    ' ',
  ),
);

export function wordsOf(text: string) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function termsOf(text: string) {
  const all = wordsOf(text);
  const telling = all.filter((word) => word.length >= SHORT && !small.has(word));
  return telling.length > 0 ? telling : all;
}

const isLike = (term: string, word: string) => word.startsWith(term) || (word.length >= STEM && term.startsWith(word));

export type Weighted = { text: string; weight: number };

export function scoreOf(terms: string[], fields: Weighted[]) {
  const known = fields.map(({ text, weight }) => ({ words: wordsOf(text), weight }));
  const scores = terms.map((term) =>
    Math.max(0, ...known.map(({ words, weight }) => (words.some((word) => isLike(term, word)) ? weight : 0))),
  );
  const found = scores.filter((score) => score > 0).length;
  return found * 2 >= terms.length ? scores.reduce((sum, score) => sum + score, 0) : 0;
}

export const hasAll = (terms: string[], text: string) =>
  terms.every((term) => wordsOf(text).some((word) => isLike(term, word)));
