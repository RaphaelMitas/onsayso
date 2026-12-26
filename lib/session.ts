import { withAuth } from '@workos-inc/authkit-nextjs';
import { headers } from 'next/headers';
import { demoToken, isDemo } from './demo';

export async function sessionToken() {
  if (isDemo) return await demoToken();
  const passedSignInCheck = (await headers()).has('x-workos-middleware');
  if (!passedSignInCheck) return null;
  const { accessToken } = await withAuth();
  return accessToken ?? null;
}
