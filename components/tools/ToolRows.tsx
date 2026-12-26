'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { api } from '@/convex/_generated/api';
import { asSentence, firstName, levelLabel, momentWords, yourReasons } from '@/lib/words';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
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
          <Status tone="ok">{levelLabel[tool.level]}</Status>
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
  const owner = firstName(tool.owner ?? 'The owner');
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
                  <span aria-hidden="true"> · </span>“{tool.request.note}”
                </>
              )}
            </>
          ) : (
            <>
              {asSentence(tool.description)} {owner} decides who gets it.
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
      {asking && (
        <RequestDialog tool={tool} decider={tool.isOwner ? 'An admin' : owner} onClose={() => setAsking(false)} />
      )}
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
          <Status tone="wait">{waitingFor({ ...tool, ...request })}</Status>
          <span aria-hidden="true"> · </span>Asked {momentWords(request.askedAt, now)}
        </>
      }
      aside={
        <Button
          pending={pending}
          aria-label={`Withdraw the request for ${tool.name}`}
          onClick={() =>
            void run(async () => {
              await withdraw({ requestId: request.id });
              notify('Request withdrawn');
            })
          }
        >
          Withdraw
        </Button>
      }
    >
      <Problem>{problem}</Problem>
    </Row>
  );
}

type Waiting = { owner: string | null; isOwner: boolean; escalated: boolean };

export function waitingFor({ owner, isOwner, escalated }: Waiting) {
  if (isOwner) return 'Waiting for an admin';
  return `Waiting for ${firstName(owner ?? 'the owner')}${escalated ? ' or an admin' : ''}`;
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
          {isDraft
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

export function TurnOnButton({ tool }: { tool: Pick<HomeTool, 'id' | 'slug' | 'name' | 'status' | 'pausedByAdmin'> }) {
  const { me } = useViewer();
  const update = useMutation(api.tools.update);
  const { run, pending, problem } = useRun();
  if ((tool.status === 'draft' || tool.pausedByAdmin) && !me.isAdmin) return null;
  const turnOn = () =>
    run(async () => {
      await update({ toolId: tool.id, status: 'active' });
      notify(`${tool.name} is on`, { label: 'Choose who gets it', href: `/tools/${tool.slug}?tab=people` });
    });
  return (
    <>
      <Button pending={pending} onClick={() => void turnOn()} aria-label={`Turn on ${tool.name}`}>
        Turn on
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}
