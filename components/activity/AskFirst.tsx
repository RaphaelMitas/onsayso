'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { Status } from '../ui/Status';

type State = NonNullable<FunctionReturnType<typeof api.activity.view>>['state'];

export function AskFirst({ state, onOpen }: { state: State; onOpen: () => Promise<null> }) {
  const sendsEmail = useQuery(api.settings.whatWeStore)?.sendsEmail;
  const { run, pending, problem } = useRun();
  const by = state.by ?? 'The second person';
  if (state.is === 'agreed') {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="max-w-prose">
          <Status tone="ok">{by} agreed.</Status> It stays open for 30 minutes from the moment you open it.
        </p>
        <Button look="primary" pending={pending} onClick={() => void run(async () => void (await onOpen()))}>
          Open it now
        </Button>
        <Problem>{problem}</Problem>
      </div>
    );
  }
  return (
    <p className="max-w-prose">
      {state.is === 'declined' ? (
        <>
          <Status tone="no">{by} did not agree.</Status> It stays closed.
        </>
      ) : (
        <>
          <Status tone="wait">Waiting for {by}.</Status> It opens only when {by} agrees too. This page changes by itself
          {sendsEmail && ', and you get an email'}.
        </>
      )}
    </p>
  );
}
