import { base64url, exportPKCS8, importPKCS8, SignJWT } from 'jose';

export type PushKeys = { publicKey: string; privateKey: string };
export type PushAddress = { endpoint: string; p256dh: string; auth: string };

const CURVE = 'P-256';
const POINT_BYTES = 65;
const AUTH_BYTES = 16;
const SALT_BYTES = 16;
const RECORD_BYTES = 4096;
const LAST_RECORD = 2;
const TOKEN_LIFETIME = '12h';
const GONE = [404, 410];

const pushServices = [
  /^fcm\.googleapis\.com$/,
  /^jmt17\.google\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([\w-]+\.)+push\.apple\.com$/,
  /^([\w-]+\.)+notify\.windows\.com$/,
];

const encoder = new TextEncoder();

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
  return { publicKey: base64url.encode(publicKey), privateKey: await exportPKCS8(pair.privateKey) };
}

function joined(...parts: Uint8Array[]) {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

async function derived(
  secret: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

async function sealed(words: string, { p256dh, auth }: PushAddress) {
  const curve = { name: 'ECDH', namedCurve: CURVE };
  const theirs = new Uint8Array(bytesIn(p256dh));
  const pair = await crypto.subtle.generateKey(curve, true, ['deriveBits']);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const device = await crypto.subtle.importKey('raw', theirs, curve, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: device }, pair.privateKey, 256);
  const about = joined(encoder.encode('WebPush: info\0'), theirs, ours);
  const secret = await derived(new Uint8Array(shared), new Uint8Array(bytesIn(auth)), about, 32);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const contentKey = await derived(secret, salt, joined(encoder.encode('Content-Encoding: aes128gcm\0')), 16);
  const iv = await derived(secret, salt, joined(encoder.encode('Content-Encoding: nonce\0')), 12);
  const key = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  const record = joined(encoder.encode(words), Uint8Array.of(LAST_RECORD));
  const hidden = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, record));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_BYTES);
  return joined(salt, size, Uint8Array.of(ours.length), ours, hidden);
}

async function signedFor(endpoint: string, { publicKey, privateKey }: PushKeys, contact: string) {
  const key = await importPKCS8(privateKey, 'ES256');
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
    .setAudience(new URL(endpoint).origin)
    .setSubject(contact)
    .setExpirationTime(TOKEN_LIFETIME)
    .sign(key);
  return `vapid t=${token}, k=${publicKey}`;
}

type Push = { address: PushAddress; keys: PushKeys; contact: string; words: string; seconds: number };

export async function push({ address, keys, contact, words, seconds }: Push): Promise<'taken' | 'gone' | 'failed'> {
  const request = {
    method: 'POST',
    headers: {
      'Authorization': await signedFor(address.endpoint, keys, contact),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'TTL': String(seconds),
      'Urgency': 'high',
    },
    body: await sealed(words, address),
  };
  const status = await fetch(address.endpoint, request).then(
    (response) => response.status,
    () => 0,
  );
  if (GONE.includes(status)) return 'gone';
  if (status >= 200 && status < 300) return 'taken';
  console.error(`A push service did not take a message (status ${status}).`);
  return 'failed';
}
