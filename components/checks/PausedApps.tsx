'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { clock } from '@/lib/words';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';

type Paused = FunctionReturnType<typeof api.loops.paused>[number];

export function PausedApps() {
  const paused = useQuery(api.loops.paused);
  return (
    <div role="status">
      {paused?.map((app) => (
        <PausedApp key={app.id} app={app} />
      ))}
    </div>
  );
}

function PausedApp({ app }: { app: Paused }) {
  const goOn = useMutation(api.loops.goOn);
  const { run, pending, problem } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-fill px-4 py-2.5 print:hidden">
      <p className="min-w-0 flex-1 basis-60">
        <strong className="font-semibold">
          {app.agent} is paused until {clock(app.until)}.
        </strong>{' '}
        It made far too many calls in a short time and looked stuck.
      </p>
      <Button pending={pending} onClick={() => void run(async () => void (await goOn({ pauseId: app.id })))}>
        Let it go on now
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}
