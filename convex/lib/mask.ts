import type { ActionInput } from './input';
import { fillLabel } from './input';

const MAX_LENGTH = 2000;
const HIDDEN = 'hidden';

const SECRET_KEY =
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

function looksSecret(text: string) {
  return SECRET_VALUES.some((pattern) => pattern.test(text)) || (text.match(CARD_LIKE) ?? []).some(isCardNumber);
}

function mask(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(mask);
  if (typeof value === 'object' && value !== null) return maskFields(value);
  return (typeof value === 'string' || typeof value === 'number') && looksSecret(String(value)) ? HIDDEN : value;
}

function maskFields(fields: object) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, inner]) => [key, SECRET_KEY.test(key) ? HIDDEN : mask(inner)]),
  );
}

export const maskedText = (text: string) => (looksSecret(text) ? HIDDEN : text);

export function maskedInputs(input: ActionInput) {
  return JSON.stringify(maskFields(input)).slice(0, MAX_LENGTH);
}

export function maskedLabel(template: string, input: ActionInput) {
  return fillLabel(template, maskFields(input)).slice(0, MAX_LENGTH);
}
