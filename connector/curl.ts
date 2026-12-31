import type { ActionConfig } from './config.ts';

type Method = ActionConfig['method'];
type Json = NonNullable<ActionConfig['body']> | null;
type Piece = { place: 'path' | 'query' | 'body'; key: string; value: Json; name: string; isLikely: boolean };

export type Pasted = {
  method: Method;
  origin: string;
  path: string[];
  query: [string, string][];
  body: Json | undefined;
  headers: [string, string][];
  pieces: Piece[];
};

const METHODS: readonly string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] satisfies Method[];
const isMethod = (text: string): text is Method => METHODS.includes(text);

const WORD = /\$'((?:\\[^]|[^'\\])*)'|'([^']*)'|"((?:\\[^]|[^"\\])*)"|\\([^])|((?:(?!\$')[^\s'"\\])+)|(\s+)/g;
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r' };

const HEADER = new Set(['-H', '--header']);
const DATA = new Set(['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--json']);
const WITH_VALUE = new Set(['-A', '--user-agent', '-e', '--referer', '-o', '--output', '-m', '--max-time', '-w']);
const COOKIE = new Set(['-b', '--cookie', '-c', '--cookie-jar']);
const FILES = new Set(['-F', '--form', '--data-urlencode', '-T', '--upload-file', '-K', '--config', '-E', '--cert']);
const SHORT_WITH_VALUE = /^-[XHdubFAeom]./;

const ADDED_BY_BROWSERS =
  /^(accept|accept-language|accept-encoding|content-type|content-length|user-agent|referer|origin|connection|host|priority|dnt|pragma|cache-control|upgrade-insecure-requests|x-acting-person|sec-.*)$/i;

const PLACEHOLDER = /^(?:\{(\w+)\}|<(\w+)>|:([a-z]\w*))$/i;
const LOOKS_CHANGING = /^\d+$|^[0-9a-f-]{16,}$|^[a-z]{0,5}[-_]?\d{2,}$/i;
const IS_SEARCH = /^(q|query|s|search|words)$/i;
const SECRET_NAME = /key|token|secret|pass|signature/i;

export function splitWords(line: string) {
  const text = line.replace(/\\\r?\n/g, ' ').trim();
  const words: string[] = [];
  let word: string | null = null;
  let read = 0;
  for (const [all, escaped, single, double, one, plain, space] of text.matchAll(WORD)) {
    read += all.length;
    if (space !== undefined) {
      if (word !== null) words.push(word);
      word = null;
      continue;
    }
    const part =
      escaped?.replace(/\\([^])/g, (_, sign: string) => ESCAPES[sign] ?? sign) ??
      single ??
      double?.replace(/\\(["\\$`])/g, '$1') ??
      one ??
      plain;
    word = (word ?? '') + part;
  }
  if (read < text.length)
    throw new Error('A quote is not closed in this line. Copy the whole line and paste it again.');
  return word === null ? words : [...words, word];
}

function readOptions(words: string[]) {
  const found = { method: '', address: '', headers: [] as [string, string][], data: [] as string[], user: '' };
  const rest = words.flatMap((word) =>
    SHORT_WITH_VALUE.test(word) ? [word.slice(0, 2), word.slice(2).replace(/^=/, '')] : [word],
  );
  while (rest.length > 0) {
    const word = rest.shift() ?? '';
    const value = () => rest.shift() ?? '';
    if (word === '-X' || word === '--request') found.method = value().toUpperCase();
    else if (HEADER.has(word)) {
      const [name, ...text] = value().split(':');
      if (/^cookie$/i.test(name.trim())) refuseCookie();
      found.headers.push([name.trim(), text.join(':').trim()]);
    } else if (DATA.has(word)) found.data.push(value());
    else if (word === '-u' || word === '--user') found.user = value();
    else if (word === '--url') found.address = value();
    else if (COOKIE.has(word)) refuseCookie();
    else if (FILES.has(word)) throw new Error(`Lines with ${word} do not work here yet. JSON does.`);
    else if (WITH_VALUE.has(word)) value();
    else if (!word.startsWith('-')) found.address ||= word;
  }
  return found;
}

function refuseCookie(): never {
  throw new Error(
    'This line carries a cookie, which is your own sign-in. Everyone would act as you. Ask the tool for an API key instead.',
  );
}

function readBody(data: string[]): Json | undefined {
  if (data.length === 0) return undefined;
  try {
    return JSON.parse(data.join('&'));
  } catch {
    throw new Error('Only JSON can be sent in the body for now, and this line sends something else.');
  }
}

const isFields = (value: Json | undefined): value is Record<string, Json> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const fieldName = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\W+/g, '_')
    .replace(/^_+|_+$/g, '') || 'value';

const singular = (word: string) =>
  word.replace(/ies$/, 'y').replace(/([^s])s$/, (all, letter: string) => (word.length > 3 ? letter : all));

function decoded(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function piecesOf({ path, query, body }: Pick<Pasted, 'path' | 'query' | 'body'>): Piece[] {
  const placeholderIn = (value: Json) => PLACEHOLDER.exec(String(value))?.slice(1).find(Boolean);
  const inPath = path.flatMap((segment, index): Piece[] => {
    const value = decoded(segment);
    if (!value) return [];
    const before = path[index - 1] ? singular(decoded(path[index - 1])) : 'value';
    const name = placeholderIn(value) ?? (/^\d+$/.test(value) ? `${before} number` : before);
    const isLikely = placeholderIn(value) !== undefined || LOOKS_CHANGING.test(value);
    return [{ place: 'path', key: String(index), value, name: fieldName(name), isLikely }];
  });
  const named = (place: 'query' | 'body', key: string, value: Json, isLikely: boolean): Piece[] =>
    SECRET_NAME.test(key) || typeof value === 'object'
      ? []
      : [
          {
            place,
            key,
            value,
            name: fieldName(placeholderIn(value) ?? (IS_SEARCH.test(key) ? 'search words' : key)),
            isLikely,
          },
        ];
  const inQuery = query.flatMap(([key, value]) =>
    named(
      'query',
      key,
      decoded(value.replaceAll('+', ' ')),
      !/^(limit|page|format|per_page|size|sort|order)$/i.test(key),
    ),
  );
  const inBody = isFields(body) ? Object.entries(body).flatMap(([key, value]) => named('body', key, value, true)) : [];
  return [...inPath, ...inQuery, ...inBody];
}

const asBasic = (user: string): [string, string] => ['Authorization', `Basic ${Buffer.from(user).toString('base64')}`];

export function readRequest(line: string): Pasted {
  const words = splitWords(line);
  const { method, address, headers, data, user } = readOptions(words[0] === 'curl' ? words.slice(1) : words);
  const full = /^https?:\/\//i.test(address) ? address : `http://${address}`;
  if (!address || !URL.canParse(full)) throw new Error('There is no web address in this line.');
  const url = new URL(full);
  const signIn = user || (url.username ? `${decoded(url.username)}:${decoded(url.password)}` : '');
  const body = readBody(data);
  const chosen = method || (body === undefined ? 'GET' : 'POST');
  if (!isMethod(chosen)) throw new Error(`${chosen} requests do not work here.`);
  if (chosen === 'GET' && body !== undefined) throw new Error('A GET request cannot have a body.');
  const path = url.pathname.split('/').slice(1);
  const query = url.search
    .slice(1)
    .split('&')
    .filter(Boolean)
    .map((pair): [string, string] => {
      const [key, ...value] = pair.split('=');
      return [key, value.join('=')];
    });
  return {
    method: chosen,
    origin: url.origin,
    path,
    query,
    body,
    headers: [
      ...headers.filter(([name]) => name && !ADDED_BY_BROWSERS.test(name)),
      ...(signIn ? [asBasic(signIn)] : []),
    ],
    pieces: piecesOf({ path, query, body }),
  };
}

const isAnyPlaceholder = (value: Json) => PLACEHOLDER.test(String(value));

export type Marked = { piece: Piece; words: string };

export function actionFrom(
  { method, origin, path, query, body }: Pasted,
  { marked, ...about }: { marked: Marked[] } & Pick<ActionConfig, 'name' | 'title' | 'level' | 'headersFromEnv'>,
): ActionConfig {
  const fields = marked.map(({ piece, words }) => ({ piece, words, field: fieldName(words) }));
  const blank = (place: Piece['place'], key: string) => {
    const found = fields.find(({ piece }) => piece.place === place && piece.key === key);
    return found && `{${found.field}}`;
  };
  const filledPath = path.map((segment, index) => blank('path', String(index)) ?? segment).join('/');
  const search = query.map(([key, value]) => `${key}=${blank('query', key) ?? value}`).join('&');
  const filledBody = isFields(body)
    ? Object.fromEntries(Object.entries(body).map(([key, value]) => [key, blank('body', key) ?? value]))
    : body;
  const hasExample = !fields.some(({ piece }) => isAnyPlaceholder(piece.value));
  return {
    ...about,
    description: `${about.title}.`,
    input: {
      properties: Object.fromEntries(
        fields.map(({ piece, words, field }) => [
          field,
          { type: typeof piece.value === 'object' ? 'string' : typeof piece.value, description: words },
        ]),
      ),
      required: fields.map(({ field }) => field),
    },
    method,
    url: `${origin}/${filledPath}${search ? `?${search}` : ''}`,
    ...(filledBody === undefined ? {} : { body: filledBody }),
    ...(hasExample ? { example: Object.fromEntries(fields.map(({ piece, field }) => [field, piece.value])) } : {}),
  };
}

const spaced = (text: string) => decoded(text).replace(/[-_]+/g, ' ');

export function guessTitle({ method, path }: Pasted, marked: Marked[]) {
  const blanks = marked.flatMap(({ piece }) => (piece.place === 'path' ? [Number(piece.key)] : []));
  const blank = Math.max(-1, ...blanks);
  const thing = blank > 0 ? singular(spaced(path[blank - 1])) : '';
  const last = blank === path.length - 1 ? '' : spaced(path.findLast((segment) => /\D/.test(segment)) ?? 'page');
  const deed = { GET: 'see', POST: 'create', PUT: 'change', PATCH: 'change', DELETE: 'delete' }[method];
  const isDeed = /^(search|find|look)/i.test(last) || (method !== 'GET' && thing && last);
  const title = (isDeed ? `${last} ${thing}` : `${deed} ${thing} ${last}`).replace(/\s+/g, ' ').trim().toLowerCase();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function guessTool({ origin, path, pieces }: Pasted) {
  const [host] = new URL(origin).hostname.split('.');
  if (!/^(localhost|\d+|www|api|\[.*)$/.test(host)) return spaced(host);
  const fixed = pieces.find(
    ({ place, value, isLikely }) => place === 'path' && !isLikely && !/^(api|rest|v\d+)$/i.test(String(value)),
  );
  return spaced(fixed ? path[Number(fixed.key)] : 'office tool');
}
