import type { ActionInput } from './input';

const MAX_KEPT = 2000;
const MAX_VALUE = 500;
const HIDDEN = 'hidden';

export const SECRET_KEY =
  /pass(word|code|phrase|wort)|secret|token|api.?key|private.?key|access.?key|authori[sz]ation|credential|card.?(number|no)|kartennummer|iban|^(pwd|pin|cvv|cvc|card)$/i;

const SECRET_VALUES = [
  /\b(kl|klc|klt|sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[abeoprs])[-_][\w-]{8,}/,
  /\bAKIA[0-9A-Z]{12,}/,
  /\beyJ[\w-]+\.[\w-]+/,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(bearer|basic)\s+[\w.~+/=-]{8,}/i,
  /\b(pass(word|code|phrase|wort)|secret|token|api.?key|signature|pin|cvv|cvc)\s*(is|ist|[:=])\s*\S/i,
  /:\/\/[^/\s:@]+:[^/\s@]+@/,
  /(?<![\w-])(?=[\w+/=-]*\d)(?=[\w+/=-]*[A-Za-z])[\w+/=]{32,}/,
];

const CARD_LIKE = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g;

function isCardNumber(text: string) {
  const digits = [...text.replace(/\D/g, '')].map(Number).reverse();
  const sum = digits.reduce((total, digit, index) => {
    const weighted = index % 2 === 0 ? digit : digit * 2;
    return total + (weighted > 9 ? weighted - 9 : weighted);
  }, 0);
  return sum % 10 === 0;
}

export const hasSecret = (text: string) => SECRET_VALUES.some((pattern) => pattern.test(text));
export const hasCardNumber = (text: string) => (text.match(CARD_LIKE) ?? []).some(isCardNumber);
const looksSecret = (text: string) => hasSecret(text) || hasCardNumber(text);

function mask(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(mask);
  if (typeof value === 'object' && value !== null) return maskFields(value);
  return (typeof value === 'string' || typeof value === 'number') && looksSecret(String(value)) ? HIDDEN : value;
}

function maskFields(fields: object): ActionInput {
  return Object.fromEntries(
    Object.entries(fields).map(([key, inner]) => [key, SECRET_KEY.test(key) ? HIDDEN : mask(inner)]),
  );
}

const LINK_LIKE = /\S*(?::\/\/|[^\s.。．｡][.。．｡]\p{L}{2,}|(?:\d{1,3}\.){3}\d)\S*/gu;

export const withoutLinks = (text: string) => text.replace(LINK_LIKE, '(link)');

export const maskedText = (text: string) => (looksSecret(text) ? HIDDEN : text);

function shortened(value: unknown) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}… (${text.length - MAX_VALUE} more characters)` : value;
}

export function maskedInput(input: ActionInput): ActionInput {
  return Object.fromEntries(Object.entries(maskFields(input)).map(([name, value]) => [name, shortened(value)]));
}

export function keptText(input: ActionInput) {
  const kept: ActionInput = {};
  let left = MAX_KEPT;
  for (const [name, value] of Object.entries(maskedInput(input))) {
    left -= JSON.stringify([name, value]).length;
    if (left < 0) return JSON.stringify({ ...kept, '…': 'There was more than fits here.' });
    kept[name] = value;
  }
  return JSON.stringify(kept);
}
