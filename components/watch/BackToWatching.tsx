'use client';

import { useQuery } from 'convex/react';
import { enterDemo } from '@/app/actions';
import { api } from '@/convex/_generated/api';
import { firstName } from '@/lib/words';
import { Button } from '../ui/Button';

export function BackToWatching({ person }: { person: string }) {
  const persona = useQuery(api.demo.personas)?.find(({ name }) => name === person);
  if (!persona) return null;
  return (
    <form action={enterDemo}>
      <input type="hidden" name="next" value="/watch" />
      <Button type="submit" look="primary" name="person" value={persona.key}>
        Be {firstName(person)} and see what the agent does
      </Button>
    </form>
  );
}
