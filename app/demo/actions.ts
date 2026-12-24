'use server';

import { redirect } from 'next/navigation';
import { isDemo, playAs, stopPlaying } from '@/lib/demo';

export async function enterDemo(form: FormData) {
  const person = form.get('person');
  if (!isDemo || typeof person !== 'string') redirect('/');
  await playAs(person);
  redirect('/');
}

export async function leaveDemo() {
  await stopPlaying();
  redirect('/');
}
