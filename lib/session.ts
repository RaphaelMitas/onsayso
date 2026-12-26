import { withAuth } from '@workos-inc/authkit-nextjs';
import { headers } from 'next/headers';
import { demoToken, isDemo } from './demo';

export async function isMissingFile() {
  return !isDemo && !(await headers()).has('x-workos-middleware');
}

export async function sessionToken() {
  if (isDemo) return await demoToken();
  if (await isMissingFile()) return null;
  const { accessToken } = await withAuth();
  return accessToken ?? null;
}
