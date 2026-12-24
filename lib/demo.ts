import { importJWK, SignJWT } from 'jose';
import { cookies } from 'next/headers';

const COOKIE = 'demo_person';
const TOKEN_LIFETIME = '1h';

export const isDemo = process.env.DEMO_PRIVATE_JWK !== undefined;

export async function demoPerson() {
  return isDemo ? ((await cookies()).get(COOKIE)?.value ?? null) : null;
}

export async function playAs(person: string) {
  (await cookies()).set(COOKIE, person, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function stopPlaying() {
  (await cookies()).delete(COOKIE);
}

export async function demoToken() {
  const person = await demoPerson();
  if (!person || !process.env.DEMO_PRIVATE_JWK) return null;
  const key = await importJWK(JSON.parse(process.env.DEMO_PRIVATE_JWK), 'ES256');
  return await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'demo', typ: 'JWT' })
    .setSubject(person)
    .setIssuer(`${process.env.NEXT_PUBLIC_CONVEX_SITE_URL}/demo`)
    .setAudience('demo')
    .setIssuedAt()
    .setExpirationTime(TOKEN_LIFETIME)
    .sign(key);
}
