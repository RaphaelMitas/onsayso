'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { firstName } from '@/lib/words';
import { EnterAs } from './EnterAs';

export function BackToWatching({ person }: { person: string }) {
  const persona = useQuery(api.demo.personas)?.find(({ name }) => name === person);
  if (!persona) return null;
  return (
    <EnterAs person={persona.key} next="/watch">
      Be {firstName(person)} and see what the agent does
    </EnterAs>
  );
}
