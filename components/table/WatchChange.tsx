'use client';

import { useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { useRouter } from 'next/navigation';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { PlayIcon } from '../ui/icons';
import { Problem } from '../ui/Message';

type WatchChangeProps = { slug: string; change: FunctionArgs<typeof api.demoAgent.changeCell>['input'] };

export function WatchChange({ slug, change }: WatchChangeProps) {
  const changeCell = useMutation(api.demoAgent.changeCell);
  const router = useRouter();
  const { run, pending, problem } = useRun();
  const watch = () => void run(async () => router.push(`/checks/${await changeCell({ slug, input: change })}`));
  return (
    <div>
      <Button look="primary" pending={pending} onClick={watch}>
        <PlayIcon className="size-4" />
        See an AI app change a cell
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}
