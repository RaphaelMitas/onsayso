'use client';

import { useAction, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { Offer, Problem } from '../ui/Message';
import { Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { ToolDetails } from './WhyChain';

type LimitTryProps = { tool: ToolDetails; action: ToolDetails['actions'][number] };
type Ending = FunctionReturnType<typeof api.demoAgent.tryLimit>[number];

export function LimitTry({ tool, action }: LimitTryProps) {
  const { me, company } = useViewer();
  const scene = useQuery(api.demoAgent.scene, company.isDemo ? {} : 'skip');
  const tryLimit = useAction(api.demoAgent.tryLimit);
  const { run, pending, problem } = useRun();
  const [endings, setEndings] = useState<Ending[] | null>(null);
  if (scene?.refundAction !== `${tool.slug}_${action.name}`) return null;
  const isYours = tool.owner.id === me.id;
  const owner = firstName(tool.owner.name ?? 'the owner');
  return (
    <div className="mt-3 grid gap-3">
      {endings ? (
        <div className="rounded-lg bg-fill px-4 *:border-y-0">
          <Rows label="What happened">
            {endings.map(({ label, ending, requestId }) => (
              <Row
                key={label}
                title={label}
                meta={
                  ending === 'ahead' ? (
                    <Status tone="ok">Went ahead</Status>
                  ) : ending === 'yours' ? (
                    <Status tone="wait">Waits for {isYours ? 'you' : owner}</Status>
                  ) : (
                    <Status tone="no">Did not go through</Status>
                  )
                }
                aside={
                  requestId && (
                    <ButtonLink look="primary" href={`/requests/${requestId}`}>
                      Decide
                    </ButtonLink>
                  )
                }
              />
            ))}
          </Rows>
        </div>
      ) : (
        <Offer
          action={
            <Button pending={pending} onClick={() => void run(async () => setEndings(await tryLimit({})))}>
              Try it
            </Button>
          }
        >
          See it work: the AI app of Greta in Finance makes two refunds, one of 12.50 and one of 120 euros.
        </Offer>
      )}
      <Problem>{problem}</Problem>
    </div>
  );
}
