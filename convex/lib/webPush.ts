import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { Infer } from 'convex/values';
import { base64url } from 'jose';
import schema from '../schema';

export const pushKeys = schema.tables.pushKeys.validator;
export const pushAddress = schema.tables.devices.validator.pick('endpoint', 'p256dh', 'auth');
type PushKeys = Infer<typeof pushKeys>;
type PushAddress = Infer<typeof pushAddress>;

const CURVE = 'P-256';
const POINT_BYTES = 65;
const AUTH_BYTES = 16;
const GONE = [404, 410];

const pushServices = [
  /^fcm\.googleapis\.com$/,
  /^jmt17\.google\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([\w-]+\.)+push\.apple\.com$/,
  /^([\w-]+\.)+notify\.windows\.com$/,
];

function bytesIn(text: string) {
  try {
    return base64url.decode(text);
  } catch {
    return new Uint8Array();
  }
}

export function isPushAddress({ endpoint, p256dh, auth }: PushAddress) {
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
  return (
    url?.protocol === 'https:' &&
    url.port === '' &&
    pushServices.some((service) => service.test(url.hostname)) &&
    bytesIn(p256dh).length === POINT_BYTES &&
    bytesIn(auth).length === AUTH_BYTES
  );
}

export async function newPushKeys(): Promise<PushKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: CURVE }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const { d = '' } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: base64url.encode(publicKey), privateKey: d };
}

type Push = { address: PushAddress; keys: PushKeys; contact: string; words: string; seconds: number };

export async function push({ address, keys, contact, words, seconds }: Push): Promise<'taken' | 'gone' | 'failed'> {
  const { endpoint, ...secrets } = address;
  const status = await buildPushPayload(
    { data: words, options: { ttl: seconds, urgency: 'high' } },
    { endpoint, expirationTime: null, keys: secrets },
    { ...keys, subject: contact },
  )
    .then((request) => fetch(endpoint, request))
    .then(
      (response) => response.status,
      () => 0,
    );
  if (GONE.includes(status)) return 'gone';
  if (status >= 200 && status < 300) return 'taken';
  console.error(`A push service did not take a message (status ${status}).`);
  return 'failed';
}
