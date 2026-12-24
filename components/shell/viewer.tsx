'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { createContext, use } from 'react';
import { api } from '@/convex/_generated/api';
import { LockedOut } from './LockedOut';

type Me = NonNullable<FunctionReturnType<typeof api.people.me>>;
type Company = FunctionReturnType<typeof api.settings.company>;
type Viewer = { me: Me; company: Company };
type ViewerProviderProps = { me: Me | null; company: Company; children: ReactNode };

const ViewerContext = createContext<Viewer | null>(null);

export function ViewerProvider({ children, ...loaded }: ViewerProviderProps) {
  const live = useQuery(api.people.me);
  const company = useQuery(api.settings.company) ?? loaded.company;
  const me = live === undefined ? loaded.me : live;
  if (!me) return <LockedOut isDemo={company.isDemo} />;
  return <ViewerContext value={{ me, company }}>{children}</ViewerContext>;
}

export function useViewer() {
  const viewer = use(ViewerContext);
  if (!viewer) throw new Error('useViewer needs a ViewerProvider');
  return viewer;
}
