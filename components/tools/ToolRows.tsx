'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { api } from '@/convex/_generated/api';
import { asSentence, dayMonth, firstName, levelLabel, momentWords, yourReasons } from '@/lib/words';
import { focusTitle } from '@/lib/focusOnMount';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { deciderName, decidesWords, HAS_QUESTION, laterWords } from '../requests/waitWords';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Row, Tag } from '../ui/Rows';
import { Status } from '../ui/Status';
import { OpenInBrowser } from './OpenInBrowser';
import { RequestDialog } from './RequestDialog';

export type HomeTool = FunctionReturnType<typeof api.tools.home>[number];
type ToolProps = { tool: HomeTool };

const toolHref = (tool: HomeTool) => `/tools/${tool.slug}`;

export function OpenToolRow({ tool }: ToolProps) {
  if (!tool.level) return null;
  return (
    <Row
      href={toolHref(tool)}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      title={tool.name}
      tag={tool.isOwner && <Tag>Yours to run</Tag>}
      meta={
        <>
          {tool.isOffline ? (
            <Status tone="no">Offline</Status>
          ) : (
            <Status tone="ok">{levelLabel[tool.usableLevel ?? tool.level]}</Status>
          )}
          <span aria-hidden="true"> · </span>
          {yourReasons(tool.reasons)}
          {!tool.isOwner && tool.owner && (
            <span className="max-sm:hidden">
              <span aria-hidden="true"> · </span>
              {firstName(tool.owner)} runs it
            </span>
          )}
        </>
      }
      aside={tool.browser === 'linked' && <OpenInBrowser tool={tool} />}
    />
  );
}

export function LockedToolRow({ tool }: ToolProps) {
  const [asking, setAsking] = useState(false);
  return (
    <Row
      href={toolHref(tool)}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      title={tool.name}
      tag={tool.isOwner && <Tag>Yours to run</Tag>}
      meta={
        <>
          {tool.request?.status === 'declined' ? (
            <>
              <Status tone="no">{firstName(tool.request.decidedBy ?? 'The owner')} declined</Status>
              {tool.request.note && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="wrap-anywhere">“{tool.request.note}”</span>
                </>
              )}
            </>
          ) : (
            <>
              {asSentence(tool.description)} {decidesWords(tool.deciders, ' who gets it')}
            </>
          )}
        </>
      }
      stacked
      aside={
        <Button className="max-sm:flex-1" onClick={() => setAsking(true)} aria-label={`Request access to ${tool.name}`}>
          {tool.request ? 'Ask again' : 'Request access'}
        </Button>
      }
    >
      {asking && <RequestDialog tool={tool} onClose={() => setAsking(false)} />}
    </Row>
  );
}

export function WaitingToolRow({ tool }: ToolProps) {
  const withdraw = useMutation(api.requests.withdraw);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const { request } = tool;
  if (!request) return null;
  return (
    <Row
      href={`/requests/${request.id}`}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      title={tool.name}
      meta={
        <>
          <Status tone="wait">
            {request.hasQuestion ? HAS_QUESTION : `Waiting for ${deciderName(tool.deciders)}`}
          </Status>
          <span aria-hidden="true"> · </span>Asked {momentWords(request.askedAt, now)}
          {request.escalated && !request.hasQuestion && <p>{laterWords({ ...tool.deciders, escalated: true })}</p>}
        </>
      }
      aside={
        request.hasQuestion ? (
          <ButtonLink href={`/requests/${request.id}`} aria-label={`Answer the question about ${tool.name}`}>
            Answer
          </ButtonLink>
        ) : (
          <Button
            pending={pending}
            aria-label={`Withdraw the request for ${tool.name}`}
            onClick={() =>
              void run(async () => {
                await withdraw({ requestId: request.id });
                notify('Request withdrawn');
                focusTitle();
              })
            }
          >
            Withdraw
          </Button>
        )
      }
    >
      <Problem>{problem}</Problem>
    </Row>
  );
}

export function SleepingToolRow({ tool }: ToolProps) {
  const { me } = useViewer();
  const isDraft = tool.status === 'draft';
  return (
    <Row
      href={toolHref(tool)}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      title={tool.name}
      meta={
        <>
          <Status tone="off">{isDraft ? 'New' : 'Paused'}</Status>
          <span aria-hidden="true"> · </span>
          {tool.newComputer
            ? newComputerWords(tool.newComputer)
            : isDraft
              ? me.isAdmin
                ? `${tool.owner} added this. Nobody can use it until you turn it on.`
                : 'An admin has to turn it on first.'
              : tool.pausedByAdmin
                ? 'An admin paused it. Only an admin can turn it on again.'
                : 'Nobody can use it right now.'}
        </>
      }
      aside={<TurnOnButton tool={tool} />}
    />
  );
}

type NewComputer = NonNullable<HomeTool['newComputer']>;

export function newComputerWords({ by, at, isShared, mayTurnOn }: NewComputer) {
  if (!mayTurnOn) return 'You made a new command for its connector, so its owner or another admin has to turn it on.';
  const what = `${by} made a new command for its connector on ${dayMonth(at)}, so it may run on another computer now.`;
  return isShared ? `${what} Did you expect this?` : `${what} That computer does not share it yet.`;
}

type SleepingTool = Pick<HomeTool, 'id' | 'slug' | 'name' | 'status' | 'pausedByAdmin' | 'newComputer'>;

export function TurnOnButton({ tool }: { tool: SleepingTool }) {
  const { me } = useViewer();
  const update = useMutation(api.tools.update);
  const { run, pending, problem } = useRun();
  const [looking, setLooking] = useState(false);
  const { newComputer } = tool;
  if (newComputer && !(newComputer.isShared && newComputer.mayTurnOn)) return null;
  if ((tool.status === 'draft' || tool.pausedByAdmin) && !me.isAdmin) return null;
  const turnOn = () =>
    run(async () => {
      await update({ toolId: tool.id, status: 'active' });
      notify(`${tool.name} is on`, { label: 'Choose who gets it', href: `/tools/${tool.slug}?tab=people` });
    });
  return (
    <>
      <Button
        pending={pending}
        onClick={() => (newComputer ? setLooking(true) : void turnOn())}
        aria-label={`Turn on ${tool.name}`}
      >
        Turn on
      </Button>
      {newComputer && looking ? (
        <ConfirmDialog
          title={`Turn on ${tool.name}?`}
          confirm="Yes, turn it on"
          pending={pending}
          problem={problem}
          onConfirm={turnOn}
          onClose={() => setLooking(false)}
        >
          <p>{newComputerWords(newComputer)}</p>
          <p className="text-soft">
            If not, leave it off and ask {newComputer.by}. A wrong computer could read what is sent and give false
            answers.
          </p>
        </ConfirmDialog>
      ) : (
        <Problem>{problem}</Problem>
      )}
    </>
  );
}
