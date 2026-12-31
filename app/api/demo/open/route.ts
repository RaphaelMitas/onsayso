import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { isDemo, playAs } from '@/lib/demo';
import { ownPath } from '@/lib/ownPath';

export async function GET({ nextUrl }: NextRequest) {
  const person = nextUrl.searchParams.get('person');
  if (isDemo && person) await playAs(person);
  redirect(ownPath(nextUrl.searchParams.get('next')));
}
