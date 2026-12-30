import { authkitMiddleware } from '@workos-inc/authkit-nextjs';
import { NextFetchEvent, NextRequest, NextResponse } from 'next/server';

const redirectUri =
  process.env.VERCEL_ENV === 'preview'
    ? `https://${process.env.VERCEL_BRANCH_URL}/callback`
    : process.env.VERCEL_ENV === 'production'
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}/callback`
      : undefined;

const withWorkOS = authkitMiddleware({
  eagerAuth: true,
  middlewareAuth: { enabled: true, unauthenticatedPaths: ['/', '/sign-in', '/sign-up'] },
  redirectUri,
});

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return process.env.DEMO_PRIVATE_JWK ? NextResponse.next() : withWorkOS(request, event);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|m?js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
