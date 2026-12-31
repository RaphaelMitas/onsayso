import { TOOL_ANSWERS_WITHIN_MS } from '../convex/lib/jobTimes.ts';
import type { Outcome } from '../convex/lib/outcome.ts';
import { clip } from '../convex/lib/outcome.ts';
import type { ActionConfig } from './config.ts';

type Input = Record<string, unknown>;
type Json = ActionConfig['body'];

export const MAX_DETAIL = 2000;
export const FIELD = /\{(\w+)\}/g;
export const UNCLEAR = 'It is not clear if this went through. Look there before you try again.';
const NEVER_ARRIVED = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'];
const NOT_TRUSTED = [
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
];
const TRUST_IT =
  'If your company has its own certificate, set NODE_EXTRA_CA_CERTS to that file before you start it again.';

const asText = (value: unknown) =>
  value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);

function fillPath(path: string, input: Input) {
  return path
    .split('/')
    .map((segment) => {
      const filled = segment.replace(FIELD, (_, field: string) => encodeURIComponent(asText(input[field])));
      if (segment.includes('{') && ['', '.', '..'].includes(filled)) throw new Error('This input is not allowed here.');
      return filled;
    })
    .join('/');
}

export function addressOf(template: string, input: Input) {
  const [path, ...query] = template.split('?');
  const search = query.join('?').replace(FIELD, (_, field: string) => encodeURIComponent(asText(input[field])));
  return search ? `${fillPath(path, input)}?${search}` : fillPath(path, input);
}

export function fillBody(template: Json, input: Input): unknown {
  if (typeof template === 'string') {
    const [, whole] = /^\{(\w+)\}$/.exec(template) ?? [];
    return whole ? input[whole] : template.replace(FIELD, (_, field: string) => asText(input[field]));
  }
  if (Array.isArray(template)) return template.map((item) => fillBody(item, input));
  if (typeof template === 'object' && template !== null) {
    return Object.fromEntries(Object.entries(template).map(([key, value]) => [key, fillBody(value, input)]));
  }
  return template;
}

function secretHeaders(action: ActionConfig, env: Record<string, string | undefined>) {
  return Object.entries(action.headersFromEnv).map(([header, variable]): [string, string] => {
    const value = env[variable];
    if (!value) throw new Error(`${variable} is missing on the office computer.`);
    if (!/^[\t\x20-\x7e\x80-\xff]+$/.test(value)) throw new Error(`${variable} has signs that cannot be sent.`);
    return [header, value];
  });
}

export function requestFor(
  action: ActionConfig,
  { input, person, env }: { input: Input; person: string; env: Record<string, string | undefined> },
) {
  return new Request(addressOf(action.url, input), {
    method: action.method,
    redirect: 'manual',
    signal: AbortSignal.timeout(TOOL_ANSWERS_WITHIN_MS),
    headers: [
      ...secretHeaders(action, env),
      ['X-Acting-Person', person],
      ...(action.body === undefined ? [] : [['Content-Type', 'application/json'] satisfies [string, string]]),
    ],
    body: action.body === undefined ? undefined : JSON.stringify(fillBody(action.body, input)),
  });
}

function codeOf(error: unknown) {
  if (!(error instanceof Error)) return '';
  const { cause } = error;
  return typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
}

export function neverSent(error: unknown) {
  const code = codeOf(error);
  if (NEVER_ARRIVED.includes(code))
    return { problem: 'The office computer cannot reach the tool, so nothing happened.' };
  if (!NOT_TRUSTED.includes(code)) return null;
  return {
    problem: 'The office computer does not trust the certificate of the tool, so nothing happened.',
    detail: TRUST_IT,
  };
}

export async function send(
  request: Request,
  level: ActionConfig['level'],
  onAnswer: (response: Response) => void = () => {},
): Promise<Outcome> {
  try {
    const response = await fetch(request);
    onAnswer(response);
    const text = await response.text();
    if (response.ok) return { ok: true, text: clip(text) || 'Done.' };
    const { status } = response;
    const problem = `The tool answered with an error (${status}).`;
    const detail = text.slice(0, MAX_DETAIL);
    const isRefusal = status >= 400 && status < 500 && status !== 408;
    if (level === 'look' || isRefusal) return { ok: false, problem, detail };
    return { ok: false, ended: 'unknown', problem: `${problem} ${UNCLEAR}`, detail };
  } catch (error) {
    const why = neverSent(error);
    if (why) return { ok: false, ...why };
    if (level === 'look') return { ok: false, problem: 'The tool did not answer in time.' };
    return { ok: false, ended: 'unknown', problem: `The tool did not answer. ${UNCLEAR}` };
  }
}
