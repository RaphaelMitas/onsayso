'use server';

import { signOut } from '@workos-inc/authkit-nextjs';
import { fetchMutation } from 'convex/nextjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { api } from '@/convex/_generated/api';
import { isDemo, playAs, stopPlaying } from '@/lib/demo';
import { ownPath } from '@/lib/ownPath';
import { sessionToken } from '@/lib/session';

const DEVICE = 'device_with_messages';
const YEAR = 365 * 24 * 60 * 60;
const PATIENCE_MS = 3000;

export async function enterDemo(form: FormData) {
  const person = form.get('person');
  const next = form.get('next');
  if (isDemo && typeof person === 'string') await playAs(person);
  redirect(ownPath(next));
}

export async function rememberDevice(endpoint: string) {
  (await cookies()).set(DEVICE, endpoint, { httpOnly: true, secure: !isDemo, sameSite: 'lax', maxAge: YEAR });
}

async function endMessages() {
  const jar = await cookies();
  const endpoint = jar.get(DEVICE)?.value;
  const token = endpoint && (await sessionToken());
  if (!token) return;
  jar.delete(DEVICE);
  await fetchMutation(api.devices.remove, { endpoint }, { token });
}

export async function leave() {
  const patience = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  await Promise.race([endMessages().catch(() => console.error('A device could not be stopped.')), patience]);
  if (!isDemo) return await signOut();
  await stopPlaying();
  redirect('/');
}
