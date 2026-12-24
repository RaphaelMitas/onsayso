'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { createContext, use } from 'react';
import { api } from '@/convex/_generated/api';

type Me = NonNullable<FunctionReturnType<typeof api.people.me>>;
type Company = FunctionReturnType<typeof api.settings.company>;
type Viewer = { me: Me; company: Company };

const ViewerContext = createContext<Viewer | null>(null);

export function ViewerProvider({ me, company, children }: Viewer & { children: ReactNode }) {
  const viewer = {
    me: useQuery(api.people.me) ?? me,
    company: useQuery(api.settings.company) ?? company,
  };
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}

export function useViewer() {
  const viewer = use(ViewerContext);
  if (!viewer) throw new Error('useViewer needs a ViewerProvider');
  return viewer;
}
