'use server';

import { signOut } from '@workos-inc/authkit-nextjs';
import { redirect } from 'next/navigation';
import { isDemo, playAs, stopPlaying } from '@/lib/demo';

export async function enterDemo(form: FormData) {
  const person = form.get('person');
  if (isDemo && typeof person === 'string') await playAs(person);
  redirect('/');
}

export async function leave() {
  if (!isDemo) return await signOut();
  await stopPlaying();
  redirect('/');
}
