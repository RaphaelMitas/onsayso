import { fetchQuery } from 'convex/nextjs';
import { cookies } from 'next/headers';
import { api } from '@/convex/_generated/api';

const COOKIE = 'sample_session';
const ONE_HOUR = 60 * 60;

export const samplePath = (slug: string) => `/sample/${encodeURIComponent(slug)}`;

export async function sampleSession() {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function keepSession(slug: string, session: string) {
  (await cookies()).set(COOKIE, session, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: samplePath(slug),
    maxAge: ONE_HOUR,
  });
}

export async function samplePage(slug: string) {
  const session = await sampleSession();
  return session ? await fetchQuery(api.samples.page, { slug, session }) : null;
}
