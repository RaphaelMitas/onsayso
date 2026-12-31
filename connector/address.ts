import { maskedText } from '../convex/lib/mask.ts';
import { firstFree } from '../convex/lib/numbered.ts';
import type { ActionConfig } from './config.ts';
import { actionSchema } from './config.ts';
import { MAX_NAME, plainName } from './servers.ts';
import { bold } from './terminal.ts';

type Part = { before: string; text: string; value: string; name: string; isSecret: boolean; canChange: boolean };
export type Address = { origin: string; host: string; parts: Part[] };
export type Changing = { part: Part; words: string };

const SECRET_NAME = /key|token|secret|pass|signature/i;

function decoded(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function partOf(before: string, text: string, value: string, name: string): Part {
  const isSecret = SECRET_NAME.test(name) || maskedText(value) !== value;
  return { before, text, value, name, isSecret, canChange: text !== '' && !isSecret };
}

export function readAddress(line: string): Address {
  const url = /^https?:\/\/\S+$/i.test(line) && URL.canParse(line) ? new URL(line) : null;
  if (!url || /[{}]/.test(url.host)) {
    throw new Error('This is not a full address. It starts with http:// or https://, copy it from your browser.');
  }
  if (url.username || url.password) {
    throw new Error(
      'Leave the user name and password out of the address. You are asked for them when they are needed.',
    );
  }
  const withoutBraces = (text: string) => text.replace(/[{}]/g, encodeURIComponent);
  const folders = withoutBraces(url.pathname).slice(1).split('/');
  const inPath = folders.map((text, index) => {
    const name = decoded(folders[index - 1] ?? 'word').replace(/[-_]+/g, ' ');
    const isNumber = /^\d+$/.test(text);
    return partOf('/', text, decoded(text), isNumber ? `${name} number` : name);
  });
  const pairs = withoutBraces(url.search).slice(1).split('&').filter(Boolean);
  const inQuery = pairs.map((pair, index) => {
    const [key] = pair.split('=', 1);
    const text = pair.slice(key.length + 1);
    const before = `${index === 0 ? '?' : '&'}${key}${pair.includes('=') ? '=' : ''}`;
    return partOf(before, text, decoded(text.replaceAll('+', ' ')), decoded(key));
  });
  return { origin: url.origin, host: url.host, parts: [...inPath, ...inQuery] };
}

export const shownWith = ({ origin, parts }: Address, marked?: Part) =>
  origin +
  parts
    .map((part) => part.before + (part === marked ? bold(`[${part.value}]`) : part.isSecret ? '…' : part.text))
    .join('');

type About = Pick<ActionConfig, 'name' | 'title' | 'headersFromEnv'>;

export function lookUpAt({ origin, parts }: Address, changing: Changing[], about: About): ActionConfig {
  const fields = new Map<Part, string>();
  for (const { part, words } of changing) {
    const taken = [...fields.values()];
    fields.set(
      part,
      firstFree(plainName(words), MAX_NAME, (name) => taken.includes(name)),
    );
  }
  const filled = parts.map((part) => part.before + (fields.has(part) ? `{${fields.get(part)}}` : part.text));
  const each = changing.map(({ part, words }) => ({ field: fields.get(part) ?? '', words, value: part.value }));
  return actionSchema.parse({
    ...about,
    description: `${about.title}.`,
    level: 'look',
    method: 'GET',
    url: origin + filled.join(''),
    input: {
      properties: Object.fromEntries(each.map(({ field, words }) => [field, { type: 'string', description: words }])),
      required: each.map(({ field }) => field),
    },
    example: Object.fromEntries(each.map(({ field, value }) => [field, value])),
  });
}
