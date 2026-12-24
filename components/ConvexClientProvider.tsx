'use client';

import { AuthKitProvider, useAccessToken, useAuth } from '@workos-inc/authkit-nextjs/components';
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react';
import { ReactNode, useCallback, useMemo, useState } from 'react';

type Props = { expectAuth: boolean; children: ReactNode };

function useConvexClient(expectAuth: boolean) {
  const [client] = useState(() => new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { expectAuth }));
  return client;
}

export function WorkOSProvider({ expectAuth, children }: Props) {
  return (
    <AuthKitProvider>
      <ConvexProviderWithAuth client={useConvexClient(expectAuth)} useAuth={useAuthFromAuthKit}>
        {children}
      </ConvexProviderWithAuth>
    </AuthKitProvider>
  );
}

export function DemoProvider({ person, children }: { person: string | null; children: ReactNode }) {
  const useDemoAuth = useMemo(() => demoAuth(person), [person]);
  return (
    <ConvexProviderWithAuth client={useConvexClient(person !== null)} useAuth={useDemoAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}

function demoAuth(person: string | null) {
  const auth = {
    isLoading: false,
    isAuthenticated: person !== null,
    fetchAccessToken: async () => {
      const response = await fetch('/api/demo/token');
      const { token }: { token: string | null } = await response.json();
      return token;
    },
  };
  return () => auth;
}

function useAuthFromAuthKit() {
  const { user, loading: isLoading } = useAuth();
  const { getAccessToken, refresh } = useAccessToken();

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken?: boolean } = {}) => {
      if (!user) return null;
      try {
        return (await (forceRefreshToken ? refresh() : getAccessToken())) ?? null;
      } catch (error) {
        console.error('Failed to get access token:', error);
        return null;
      }
    },
    [user, refresh, getAccessToken],
  );

  return { isLoading, isAuthenticated: !!user, fetchAccessToken };
}
