const SECRET_BYTES = 32;

const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export function newSecret(prefix: 'kl' | 'klc' | 'klt' | 'once' | 'page') {
  return `${prefix}_${hex(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))}`;
}

export async function hashOf(secret: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));
}
