import { withAuth } from '@workos-inc/authkit-nextjs';
import { demoToken, isDemo } from './demo';

export async function sessionToken() {
  if (isDemo) return await demoToken();
  const { accessToken } = await withAuth();
  return accessToken ?? null;
}
