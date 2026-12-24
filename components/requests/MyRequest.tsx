'use client';

import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { waitingFor } from '../tools/ToolRows';
import { Problem } from '../ui/Message';
import { Status } from '../ui/Status';
import type { RequestDetails } from './RequestReason';

export function MyRequest({ request }: { request: RequestDetails }) {
  const { me } = useViewer();
  const withdraw = useMutation(api.requests.withdraw);
  const { run, pending, problem } = useRun();
  return (
    <div className="grid gap-3">
      <p className="text-base" role="status">
        <Status tone="wait">
          {waitingFor({ ...request, ...request.tool, isOwner: request.tool.owner === me.name })}
        </Status>
      </p>
      <p className="max-w-prose text-soft">
        This page changes as soon as there is an answer. {request.agent && `You can also ask ${request.agent} to wait.`}
      </p>
      {request.tool.account === 'personal' && (
        <p className="max-w-prose text-soft">You will also need your own account in {request.tool.name}.</p>
      )}
      <Problem>{problem}</Problem>
      <Button
        className="justify-self-start"
        pending={pending}
        onClick={() => void run(async () => void (await withdraw({ requestId: request.id })))}
      >
        Withdraw request
      </Button>
    </div>
  );
}
