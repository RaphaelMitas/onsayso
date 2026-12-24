'use server';

import { signOut } from '@workos-inc/authkit-nextjs';
import { redirect } from 'next/navigation';
import { isDemo, playAs, stopPlaying } from '@/lib/demo';

const isOwnPath = (path: string) => /^\/[\w/-]*(\?[\w=]*)?$/.test(path) && !path.startsWith('//');

export async function enterDemo(form: FormData) {
  const person = form.get('person');
  const next = form.get('next');
  if (isDemo && typeof person === 'string') await playAs(person);
  redirect(typeof next === 'string' && isOwnPath(next) ? next : '/');
}

export async function leave() {
  if (!isDemo) return await signOut();
  await stopPlaying();
  redirect('/');
}
