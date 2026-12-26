'use client';

import { useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { createContext, use } from 'react';
import { api } from '@/convex/_generated/api';
import { productName } from '@/lib/product';

const WaitingCount = createContext(0);

export function WaitingProvider({ children }: { children: ReactNode }) {
  const waiting = useQuery(api.checks.waiting);
  return <WaitingCount value={waiting?.length ?? 0}>{children}</WaitingCount>;
}

export const useWaitingCount = () => use(WaitingCount);

export function PageTitle({ title }: { title: string }) {
  const count = useWaitingCount();
  return <title>{`${count > 0 ? `(${count}) ` : ''}${title} · ${productName}`}</title>;
}
